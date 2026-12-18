import {scoped,isJudge} from "@/lib/review-scope";
import {access} from "@/lib/access";
import {discover} from "@/lib/ingestion/discovery";
import {caseKey} from "@/lib/case/store";
import {acceptExample} from "@/lib/ingestion/evidence";
import { NextResponse } from "next/server";
import { saveExposure,saveMarket, saveScenario, approve, gate, metricsFor, resolveException, ReviewError, type CaseState } from "@/lib/case/case";
import { loadCase, saveCase } from "@/lib/case/store";
import { riskChecklist } from "@/lib/case/risk-checklist";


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
  resend: process.env.ENABLE_REVIEW_EMAIL === "1" && !!(process.env.RESEND_API_KEY && process.env.CHECKER_EMAIL),
});

function view(s: CaseState) {
  return { case: s, gate: gate(s), metrics: metricsFor(s), risks: riskChecklist(s), tools: tools() };
}

async function handleGET(req:Request) {
  const identity=access(req,"read");
  if(identity instanceof Response)return identity;

  const s = loadCase(caseKey(req));
  if(new URL(req.url).searchParams.get("summary")==="1"){
    const g=gate(s);
    return NextResponse.json({
      issuerName:s.issuerName,sourceFile:s.sourceFile,simulation:!!s.upload?.simulation,
      revision:s.audit.length,lastEdit:s.audit.at(-1)?.timestamp,approval:!!s.approval,
      filing:!!s.filing,anchorNotice:!!s.anchorNotice,scenario:!!s.scenario,asOf:s.exposureSnapshot?.asOf,
      openExceptions:g.openExceptions,chainBrokenAt:g.chainBrokenAt,
      failed:g.checks.filter(c=>c.status==="fail").length,
      manual:g.checks.filter(c=>c.status==="manual_review").length
    },{headers:{"Cache-Control":"private, no-store"}});
  }
  return NextResponse.json({...view(s),identity},{headers:{"Cache-Control":"private, no-store"}});
}

async function handlePOST(req: Request) {
  const identity=access(req,"case");
  if(identity instanceof Response)return identity;

  const body = (await req.json()) as { action: string; data?:unknown; locator?:string; revision?:string; id?: string; reviewer?: string; value?: string; rationale?: string; recommendation?: string };
  try {
    if(identity){
      if(body.action==="reset"||(body.action==="approve")!==(identity.role==="checker"))
        return NextResponse.json({error:"A maker prepares the case and a separate checker approves it."},{status:403});
      body.reviewer=identity.name;
    }
    let s = loadCase(caseKey(req));
    if (body.revision !== s.audit.at(-1)?.hash) return NextResponse.json({error:"Case changed. Refresh before editing."},{status:409});
    if(body.action==="discover"&&s.upload&&!s.upload.simulation){
      const next=await discover(s);
      if(loadCase(caseKey(req)).audit.at(-1)?.hash!==body.revision)return NextResponse.json({error:"Reload this case."},{status:409});
      s=next;
    }else if(body.action==="evidence")s=acceptExample(s,body.data,body.reviewer??"",body.rationale??"");
    else if (body.action === "scenario") s=saveScenario(s,body.data,body.reviewer??"");
    else if(body.action==="exposure")s=saveExposure(s,body.data,body.reviewer??"");
    else if (body.action === "market") s=saveMarket(s,body.data,body.reviewer??"");
    else if (body.action === "resolve") s = resolveException(s, body.id ?? "", body.reviewer ?? "", body.value ?? "", body.rationale ?? "", undefined, body.locator);
    else if (body.action === "approve") s = approve(s, body.reviewer ?? "", body.recommendation ?? "");
    else if(body.action==="reset" && caseKey(req))return NextResponse.json({error:"Reset only available on the original demo."},{status:422});
    else if (body.action === "reset") return NextResponse.json(view(await (await import("@/lib/workflow/case-workflow")).startCase()));
    else return NextResponse.json({ error: "unknown action" }, { status: 400 });
    saveCase(s);
    if(isJudge()||body.action==="exposure" || body.action==="scenario" || body.action==="market" || body.action==="evidence" || !s.workflow) return NextResponse.json(view(s));
    return NextResponse.json(view(await (await import("@/lib/workflow/case-workflow")).advanceCase()));
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
}

export const GET=scoped(handleGET);

export const POST=scoped(handlePOST);
