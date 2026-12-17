import {acceptExample} from "@/lib/ingestion/evidence";
// One client API for the reviewer screen. Normally it calls the Next.js server (/api/*). In the public demo
// (NEXT_PUBLIC_DEMO=1, a static GitHub Pages build) the same case rules run in the browser on the saved Tonbo
// run: gate, resolve, maker-checker approve and the hash-chained audit log are the identical code, state is
// kept in localStorage, and the RHP pages were rendered ahead of time.
import { saveMarket, saveScenario, approve, gate, metricsFor, resolveException, ReviewError, type CaseState } from "../case/case";
import { riskChecklist } from "../case/risk-checklist";

export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
export function caseUrl(url:string){
 if(typeof window==="undefined"||DEMO)return url;
 const q=new URLSearchParams(window.location.search);
 if(q.has("case"))return url+(url.includes("?")?"&":"?")+"case="+encodeURIComponent(q.get("case")!);
 if(new URLSearchParams(window.location.search).get("issuer")!=="milestone")return url;
 return url+(url.includes("?")?"&":"?")+"issuer=milestone";
}
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type Tools = { claude: boolean; mastra: boolean; exa: boolean; firecrawl: boolean; deepgram: boolean; langfuse: boolean; resend: boolean };
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const KEY = "gatekeeper-demo-case-v2";
const DEMO_TOOLS: Tools = { claude: true, mastra: true, exa: false, firecrawl: false, deepgram: false, langfuse: false, resend: false };

function view(s: CaseState) {
  return { case: s, gate: gate(s), metrics: metricsFor(s), risks: riskChecklist(s), tools: DEMO_TOOLS };
}

async function seed(): Promise<CaseState> {
  return (await fetch(`${BASE}/demo/case.json`)).json();
}

/** The workflow stages the server's Mastra run would report, derived from the case. */
function advance(s: CaseState): CaseState {
  if (!s.workflow) return s;
  const g = gate(s);
  const now = new Date().toISOString();
  const set = (id: string, status: "done" | "waiting" | "skipped" | "pending", note: string) =>
    (s.workflow!.steps = s.workflow!.steps.map((x) => (x.id === id ? { ...x, status, note, at: now } : x)));
  if (g.openExceptions === 0 && g.canGenerate) {
    const makers = [...new Set(s.exceptions.filter((e) => e.resolution).map((e) => e.resolution!.reviewer))];
    set("maker-review", "done", `all exceptions resolved by ${makers.join(", ")}`);
    set("notify-checker", "skipped", "email is off in the public demo");
    if (s.approval) {
      set("checker-approval", "done", `approved by ${s.approval.reviewer}`);
      set("publish", "done", "IPO Working, IC Note and audit log ready");
    } else set("checker-approval", "waiting", "waiting for a second person to approve");
  } else set("maker-review", "waiting", `waiting: ${g.openExceptions} exception(s) open`);
  return s;
}

export async function getCase() {
  if (!DEMO) return (await fetch(caseUrl("/api/case"))).json();
  const saved = localStorage.getItem(KEY);
  const s = saved ? (JSON.parse(saved) as CaseState) : await seed();
  return view(s);
}

export async function postCase(body: { action: string; data?:unknown; locator?:string; revision?:string; id?: string; reviewer?: string; value?: string; rationale?: string; recommendation?: string }): Promise<Result<ReturnType<typeof view>>> {
  if (!DEMO) {
    const r = await fetch(caseUrl("/api/case"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    return r.ok ? { ok: true, data: j } : { ok: false, error: j.error };
  }
  try {
    let s: CaseState;
    if (body.action === "reset") { localStorage.removeItem(KEY); s = await seed(); }
    else {
      s = (await getCase()).case as CaseState;
      if (body.revision !== s.audit.at(-1)?.hash) throw new ReviewError("Case changed. Refresh before editing.");
      if(body.action==="evidence")s=acceptExample(s,body.data,body.reviewer??"",body.rationale??"");
    else if (body.action === "scenario") s=saveScenario(s,body.data,body.reviewer??"");
      else if (body.action === "market") s=saveMarket(s,body.data,body.reviewer??"");
      else if (body.action === "resolve") s = resolveException(s, body.id ?? "", body.reviewer ?? "", body.value ?? "", body.rationale ?? "", undefined, body.locator);
      else if (body.action === "approve") s = approve(s, body.reviewer ?? "", body.recommendation ?? "");
      s = advance(s);
      localStorage.setItem(KEY, JSON.stringify(s));
    }
    return { ok: true, data: view(s) };
  } catch (e) {
    if (e instanceof ReviewError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function getSource(key: string): Promise<Result<{ field: string; page: number; quote: string | null; matched: string; boxes: { x: number; y: number; w: number; h: number }[]; image: string }>> {
  const r = await fetch(DEMO ? `${BASE}/demo/source/${encodeURIComponent(key)}.json` : caseUrl(`/api/source?key=${encodeURIComponent(key)}`));
  if (!r.ok) return { ok: false, error: DEMO ? "No page is cited for this fact." : (await r.json()).error };
  const j = await r.json();
  if (DEMO) j.image = `${BASE}/demo/pages/p${j.page}.jpg`;
  return { ok: true, data: j };
}
