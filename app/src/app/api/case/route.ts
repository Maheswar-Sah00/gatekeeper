import { NextResponse } from "next/server";
import { approve, gate, metricsFor, resolveException, ReviewError, type CaseState } from "@/lib/case/case";
import { loadCase, saveCase } from "@/lib/case/store";
import { riskChecklist } from "@/lib/case/risk-checklist";
import { advanceCase, startCase } from "@/lib/workflow/case-workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Which tools are switched on (booleans only, never the keys).
const tools = () => ({
  claude: !!process.env.ANTHROPIC_API_KEY,
  mastra: true,
  exa: !!process.env.EXA_API_KEY,
  firecrawl: !!process.env.FIRECRAWL_API_KEY,
  deepgram: !!process.env.DEEPGRAM_API_KEY,
  langfuse: !!(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY),
  resend: !!(process.env.RESEND_API_KEY && process.env.CHECKER_EMAIL),
});

function view(s: CaseState) {
  return { case: s, gate: gate(s), metrics: metricsFor(s), risks: riskChecklist(s), tools: tools() };
}

export async function GET() {
  const s = loadCase();
  return NextResponse.json(view(s.workflow ? s : await startCase()));
}

export async function POST(req: Request) {
  const body = (await req.json()) as { action: string; id?: string; reviewer?: string; value?: string; rationale?: string; recommendation?: string };
  try {
    let s = loadCase();
    if (body.action === "resolve") s = resolveException(s, body.id ?? "", body.reviewer ?? "", body.value ?? "", body.rationale ?? "");
    else if (body.action === "approve") s = approve(s, body.reviewer ?? "", body.recommendation ?? "");
    else if (body.action === "reset") return NextResponse.json(view(await startCase()));
    else return NextResponse.json({ error: "unknown action" }, { status: 400 });
    saveCase(s);
    return NextResponse.json(view(await advanceCase()));
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
}
