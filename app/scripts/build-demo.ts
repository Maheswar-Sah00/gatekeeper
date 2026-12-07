// Builds the assets for the static public demo (GitHub Pages): the starting case, every cited RHP page as an
// image with its highlight boxes, and the Excel/Word outputs for the draft and the approved case.
// $0, no model calls. Run: npx tsx scripts/build-demo.ts
import fs from "node:fs";
import path from "node:path";
import { Packer } from "docx";
import { approve, gate, metricsFor, resolveException, type CaseState } from "../src/lib/case/case";
import { riskChecklist } from "../src/lib/case/risk-checklist";
import { pageView } from "../src/lib/ingestion/page-highlight";
import { buildIcNoteDocument } from "../src/lib/templates/ic-note";
import { buildIpoWorkingWorkbook } from "../src/lib/templates/ipo-working";

const OUT = path.resolve(__dirname, "../public/demo");
const DATA = path.resolve(__dirname, "../../data");
for (const d of ["source", "pages", "files"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const start = JSON.parse(fs.readFileSync(path.join(DATA, "processed/case-state.json"), "utf8")) as CaseState;
if (start.approval || start.exceptions.some((e) => e.resolved)) throw new Error("case-state.json is not fresh: reset the case first");
fs.writeFileSync(path.join(OUT, "case.json"), JSON.stringify(start));

async function pages() {
  const pdf = path.join(DATA, "raw", start.sourceFile);
  const done = new Set<number>();
  for (const f of start.fields) {
    const m = /^p\.(\d+)/.exec(f.record.pageOrSection ?? "");
    if (!m) continue;
    const page = Number(m[1]);
    const v = await pageView(pdf, page, f.quote ?? "", f.record.value === null ? null : String(f.record.value), 1.5, true);
    if (!done.has(page)) { fs.writeFileSync(path.join(OUT, "pages", `p${page}.jpg`), v.png); done.add(page); }
    fs.writeFileSync(path.join(OUT, "source", `${f.key}.json`), JSON.stringify({ key: f.key, field: f.record.fieldName, page, quote: f.quote, matched: v.matched, boxes: v.boxes }));
  }
  console.log(`${done.size} pages rendered`);
}

async function files(s: CaseState, stage: "draft" | "approved") {
  const g = gate(s);
  const base = { issuerName: s.issuerName, referenceCase: `${s.issuerName} — ${s.sourceFile}`, generatedAt: new Date().toISOString(), extractedFields: s.fields.map((f) => f.record), calculatedMetrics: metricsFor(s), complianceTests: g.checks };
  const wb = await buildIpoWorkingWorkbook({ ...base, exceptions: s.exceptions });
  fs.writeFileSync(path.join(OUT, "files", `IPO_Working_${stage}.xlsx`), Buffer.from(await wb.xlsx.writeBuffer()));
  const approved = !!(s.approval && g.canGenerate);
  const doc = buildIcNoteDocument({
    ...base,
    reviewerName: approved ? s.approval!.reviewer : null,
    executiveSummary: `Draft prepared from ${s.sourceFile}. ${s.fields.filter((f) => f.record.validationStatus === "verified").length} of ${s.fields.length} fields verified against the cited page; ${g.openExceptions} exception(s) open.`,
    strengths: [],
    risks: riskChecklist(s).filter((r) => r.triggered).map((r) => ({ text: `${r.check}: ${r.text}`, sourceCitation: r.sourceCitation, potentialImpactCr: null })),
    recommendation: approved ? s.approval!.recommendation : null,
  });
  fs.writeFileSync(path.join(OUT, "files", `IC_Note_${stage}.docx`), await Packer.toBuffer(doc));
}

// The same demo review as deck/shots.ps1 (demo inputs; the promoter post-offer value is marked DEMO VALUE).
function reviewed(s: CaseState): CaseState {
  const maker = "Priya Sharma (maker)";
  const steps: [string, string, string][] = [
    ["EXC-price_band_low", "665", "RHP shows [●]; price band advertisement 12-Oct-2026: Rs 665 to Rs 700."],
    ["EXC-price_band_high", "700", "RHP shows [●]; price band advertisement 12-Oct-2026: Rs 665 to Rs 700."],
    ["EXC-issue_type", "Offer for sale", "Cover p.1 and p.89: fresh issue not applicable; entire offer is an OFS."],
    ["EXC-fresh_issue_shares", "", "Pure OFS per cover p.1, no fresh issue; not applicable."],
    ["EXC-promoter_holding_post_pct", "18.57", "DEMO VALUE: to be computed from the selling-shareholder table."],
    ["EXC-auditor_qualifications", "None", "p.445: auditors have not included any qualifications, reservations or emphasis of matter."],
    ["EXC-objects_of_issue", "Listing benefits and offer for sale", "p.139: objects are listing benefits and the offer for sale."],
  ];
  for (const [id, v, why] of steps) if (s.exceptions.some((e) => e.id === id && !e.resolved)) s = resolveException(s, id, maker, v, why);
  return approve(s, "Rahul Verma (checker, Head of DCM)", "Participate in the anchor book at the cap price up to Rs 40 crore, subject to IC review of the Q1 FY27 loss and customer concentration.");
}

(async () => {
  await pages();
  await files(start, "draft");
  await files(reviewed(structuredClone(start)), "approved");
  console.log("demo assets in", OUT);
})();
