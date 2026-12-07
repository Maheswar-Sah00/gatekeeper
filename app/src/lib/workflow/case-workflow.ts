// The case as a durable workflow (Mastra, YC W25). Each stage is a step; the two human stages suspend the
// run until the maker has cleared every exception and a *different* person (checker) has approved.
// Runs inside the app (open source, no third-party service), so no deal data leaves the bank for orchestration.
import fs from "node:fs";
import path from "node:path";
import { Mastra } from "@mastra/core";
import { InMemoryStore } from "@mastra/core/storage";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { gate, type CaseState, type WorkflowStep } from "../case/case";
import { applyGapFill } from "../case/apply-gapfill";
import { riskChecklist } from "../case/risk-checklist";
import { freshCase, loadCase, saveCase } from "../case/store";
import { fillGaps } from "../gapfill/gapfill";
import { sendEmail } from "../notify/resend";

export const STAGES: { id: string; label: string }[] = [
  { id: "ingest", label: "Ingest & hash documents" },
  { id: "extract", label: "Extract facts (Claude) + verify (code)" },
  { id: "gapfill", label: "Fill gaps: provided snapshots (+ Exa/Firecrawl if authorised)" },
  { id: "analyse", label: "Ratios, 7 policy checks, risk checklist" },
  { id: "maker-review", label: "Maker clears exceptions" },
  { id: "notify-checker", label: "Request checker approval (Resend)" },
  { id: "checker-approval", label: "Checker approves (four-eyes)" },
  { id: "publish", label: "Generate IPO Working, IC Note, audit log" },
];

const IO = z.object({ ok: z.boolean() });
const now = () => new Date().toISOString();

function mark(id: string, status: WorkflowStep["status"], note: string, s: CaseState = loadCase()): CaseState {
  const steps = (s.workflow?.steps ?? STAGES.map((x) => ({ ...x, status: "pending" as const, at: null, note: "" }))).map((x) =>
    x.id === id ? { ...x, status, note, at: now() } : x
  );
  const next = { ...s, workflow: { runId: s.workflow?.runId ?? "", steps } };
  saveCase(next);
  return next;
}

const ingest = createStep({
  id: "ingest", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const pagesFile = path.resolve(process.cwd(), "../data/processed/Tonbo_RHP.pages.json");
    const doc = JSON.parse(fs.readFileSync(pagesFile, "utf8")) as { pageCount: number; sha256: string; ocr?: Record<string, number> };
    mark("ingest", "done", `RHP: ${doc.pageCount} pages, SHA-256 ${doc.sha256.slice(0, 12)}…, ${Object.keys(doc.ocr ?? {}).length} scanned page(s) OCR'd locally`);
    return { ok: true };
  },
});

const extract = createStep({
  id: "extract", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const s = loadCase();
    const verified = s.fields.filter((f) => f.record.validationStatus === "verified").length;
    mark("extract", "done", `${verified}/${s.fields.length} facts verified on the cited page; ${s.exceptions.length} sent to the maker (saved run; a live re-run costs ~$0.50)`);
    return { ok: true };
  },
});

const gapfill = createStep({
  id: "gapfill", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const s = loadCase();
    if (s.gapfill && !s.gapfill.skipped) {
      mark("gapfill", "done", `kept the run from ${s.gapfill.ranAt.slice(0, 16).replace("T", " ")} UTC (${s.gapfill.snapshots.length} snapshot(s))`, s);
      return { ok: true };
    }
    const r = await fillGaps(s.issuerName, { since: "2026-09-01T00:00:00.000Z" });
    const next = applyGapFill(s, r);
    saveCase(next);
    mark(
      "gapfill",
      r.skipped ? "skipped" : "done",
      r.skipped ? `skipped: ${r.skipped}` : `${r.snapshots.length} dated snapshot(s); ${r.suggestions.length} suggestion(s), ${r.suggestions.filter((x) => x.status === "conflict").length} conflict(s)`,
      next
    );
    return { ok: true };
  },
});

const analyse = createStep({
  id: "analyse", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const s = loadCase();
    const g = gate(s);
    const by = (st: string) => g.checks.filter((c) => c.status === st).length;
    mark("analyse", "done", `checks: ${by("pass")} pass, ${by("fail")} fail, ${by("manual_review")} manual review; ${riskChecklist(s).filter((r) => r.triggered).length} risk item(s) for IC`);
    return { ok: true };
  },
});

const makerReview = createStep({
  id: "maker-review", inputSchema: IO, outputSchema: IO,
  resumeSchema: z.object({ poke: z.boolean() }), suspendSchema: z.object({ reason: z.string() }),
  execute: async ({ suspend }) => {
    const g = gate(loadCase());
    if (g.openExceptions > 0 || !g.canGenerate) {
      const reason = g.openExceptions > 0 ? `waiting: ${g.openExceptions} exception(s) open` : `waiting: ${g.reason}`;
      mark("maker-review", "waiting", reason);
      return await suspend({ reason });
    }
    const s = loadCase();
    const makers = [...new Set(s.exceptions.filter((e) => e.resolution).map((e) => e.resolution!.reviewer))];
    mark("maker-review", "done", `all exceptions resolved by ${makers.join(", ") || "—"}`);
    return { ok: true };
  },
});

const notifyChecker = createStep({
  id: "notify-checker", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const s = loadCase();
    const r = await sendEmail(
      `Approval needed: ${s.issuerName} IPO working`,
      `<p>The ${s.issuerName} IPO working is ready for checker approval. All exceptions are resolved and every policy check is settled.</p><p>Open Gatekeeper: <a href="${process.env.APP_URL ?? "http://localhost:3100"}">${process.env.APP_URL ?? "http://localhost:3100"}</a></p>`
    );
    mark("notify-checker", r.sent ? "done" : "skipped", r.note);
    return { ok: true };
  },
});

const checkerApproval = createStep({
  id: "checker-approval", inputSchema: IO, outputSchema: IO,
  resumeSchema: z.object({ poke: z.boolean() }), suspendSchema: z.object({ reason: z.string() }),
  execute: async ({ suspend }) => {
    const s = loadCase();
    if (!s.approval) {
      mark("checker-approval", "waiting", "waiting for a second person to approve");
      return await suspend({ reason: "checker approval" });
    }
    mark("checker-approval", "done", `approved by ${s.approval.reviewer}`);
    return { ok: true };
  },
});

const publish = createStep({
  id: "publish", inputSchema: IO, outputSchema: IO,
  execute: async () => {
    const s = loadCase();
    const r = await sendEmail(`Approved: ${s.issuerName} IC pack`, `<p>${s.approval?.reviewer} approved the ${s.issuerName} IC pack.</p><p>Recommendation: ${s.approval?.recommendation}</p><p>Audit head hash: ${s.audit.at(-1)?.hash}</p>`);
    mark("publish", "done", `IPO Working, IC Note and audit log ready; ${r.note}`);
    return { ok: true };
  },
});

export const caseWorkflow = createWorkflow({ id: "ipo-case", inputSchema: IO, outputSchema: IO })
  .then(ingest).then(extract).then(gapfill).then(analyse).then(makerReview).then(notifyChecker).then(checkerApproval).then(publish)
  .commit();

type G = { gkMastra?: Mastra; gkRuns?: Map<string, unknown> };
const g = globalThis as unknown as G;
function mastra() {
  g.gkMastra ??= new Mastra({ workflows: { caseWorkflow }, storage: new InMemoryStore() });
  return g.gkMastra;
}

type Run = Awaited<ReturnType<typeof caseWorkflow.createRun>>;
const runs = (g.gkRuns ??= new Map()) as Map<string, Run>;

/** Start a fresh case and run it until the first human stage. */
export async function startCase(): Promise<CaseState> {
  const wf = mastra().getWorkflow("caseWorkflow");
  const run = await wf.createRun();
  runs.set(run.runId, run as Run);
  const s = freshCase();
  saveCase({ ...s, workflow: { runId: run.runId, steps: STAGES.map((x) => ({ ...x, status: "pending", at: null, note: "" })) } });
  await run.start({ inputData: { ok: true } });
  return loadCase();
}

/** After a human action, let the suspended stage re-check its condition. Restarts the run if the server restarted. */
export async function advanceCase(): Promise<CaseState> {
  const s = loadCase();
  const waiting = s.workflow?.steps.find((x) => x.status === "waiting");
  if (!s.workflow || !waiting) return s;
  let run = runs.get(s.workflow.runId);
  if (!run) {
    // server restarted: a new run replays the automatic stages (gap-fill is not repeated if it already ran)
    const wf = mastra().getWorkflow("caseWorkflow");
    run = (await wf.createRun()) as Run;
    runs.set(run.runId, run);
    saveCase({ ...s, workflow: { ...s.workflow, runId: run.runId } });
    await run.start({ inputData: { ok: true } });
    return loadCase();
  }
  await run.resume({ step: waiting.id, resumeData: { poke: true } });
  return loadCase();
}
