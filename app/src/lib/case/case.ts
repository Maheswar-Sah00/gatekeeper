import {policyComparison,type Policy} from "../ingestion/investment-policy";
import type { Filing } from "../ingestion/terms";
import type { AnchorNotice } from "../ingestion/evidence";
import {marketSchema, type Market} from "./market-analysis";
// One IPO review case: extracted fields → derived policy inputs → deterministic checks → gate.
// Pure functions; the UI and API routes only call these.
import type { CalculatedMetricRecord, ComplianceTestRecord, Exception, ExtractedFieldRecord } from "../calc-engine/types";
import { debtToEquity, ebitdaMarginPct, evToEbitda, netMarginPct, peRatio, returnOnEquityPct, revenueGrowthPct } from "../calc-engine/financial-metrics";
import { scenarioSchema, type Scenario } from "./scenario";
import { normaliseOutlook, canGenerateFinalNote, runMandatoryPolicyChecks, type ExposureLimits, type IssuerFinancials } from "../calc-engine/policy-rules";
import { appendEvent, verifyChain, type ChainedEvent } from "../audit/audit-chain";

export interface CaseField {
  key: string;
  record: ExtractedFieldRecord;
  quote: string | null; // verbatim source text the value was checked against
}

/** Bank-internal inputs (Capital Market Exposure summary + the proposed bid), never extracted from the RHP. */
export interface InternalInputs {
  proposedBidCr: number;
  bankHoldingPct: number;
  limits: ExposureLimits;
}

import {exposureSchema,exposureView,type Snapshot} from "./exposure";
export type Reading={page:number;period:string;value:string|number;quote:string};
export interface CaseState {
  policy?:Policy;
  discovery?:import("../ingestion/discovery").Discovery;
  upload?:{assistance?:string;statementEvidence?:Record<string,Reading[]>;simulation?:boolean;id:string;pages:number;lowText:number[];candidates:Record<string,{alternatives?:Reading[];page:number;quote:string;value?:string|number;period?:string}>};
  exposureSnapshot?:Snapshot;
  issuerName: string;
  sourceFile: string;
  isSample: boolean;
  fields: CaseField[];
  internal: InternalInputs;
  scenario?: Scenario;
  market?: Market;
  filing?: Filing;
  anchorNotice?: AnchorNotice;
  exceptions: Exception[];
  audit: ChainedEvent[];
  approval: { reviewer: string; recommendation: string; timestamp: string } | null;
  /** Last run of the gap-filling agent (Exa + Firecrawl): when, what it fetched, or why it was skipped. */
  gapfill?: { ranAt: string; queries: string[]; snapshots: { id: string; url: string; domain: string; sourceKind: string; retrievedAt: string; sha256: string }[]; skipped: string | null; costUsd: number };
  /** Orchestrated pipeline (Mastra workflow): one entry per stage. */
  workflow?: { runId: string; steps: WorkflowStep[] };
}

export interface WorkflowStep {
  id: string;
  label: string;
  status: "done" | "waiting" | "skipped" | "failed" | "pending";
  at: string | null;
  note: string;
}

const num = (s: CaseState, key: string): number | null => {
  const v = s.fields.find((f) => f.key === key && f.record.validationStatus === "verified")?.record.value;
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const str = (s: CaseState, key: string): string | null => {
  const v = s.fields.find((f) => f.key === key && f.record.validationStatus === "verified")?.record.value;
  return v === null || v === undefined || v === "" ? null : String(v);
};

/** Ratings arrive as e.g. "CARE A-; Stable" — keep the letter grade only. */
export function normaliseRating(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.toUpperCase().match(/\b(AAA|AA\+|AA-|AA|A\+|A-|A|BBB\+|BBB-|BBB|BB\+|BB-|BB|B\+|B-|B|CCC|CC|C|D)(?![A-Z])/);
  return m ? m[1]! : null;
}

export function issueTerms(s: CaseState) {
  const type = (str(s,"issue_type") ?? "").trim();
  const pure = /^(?:pure )?(?:ofs|offer for sale)(?: only)?$/i.test(type);
  const freshOnly = /^(?:pure )?fresh(?: issue)?(?: only)?$/i.test(type);
  const fresh = num(s,"fresh_issue_shares") ?? (pure ? 0 : null);
  const ofs = num(s,"ofs_shares") ?? (freshOnly ? 0 : null);
  const pre = num(s,"pre_issue_shares");
  const post = num(s,"post_issue_shares");
  const derived = pre !== null && fresh !== null ? pre + fresh : null;
  const conflict = (pure && fresh !== 0) || (freshOnly && ofs !== 0) ||
    (post !== null && derived !== null && post !== derived);
  return { fresh, ofs, shares: conflict ? null : post ?? derived, conflict };
}

export function comparablePeriods(s:CaseState,keys:string[]) {
  if(s.isSample)return true;
  const years=keys.map(key=>s.fields.find(f=>f.key===key)?.record.period?.trim().match(/^FY\s*(20\d{2})$/i)?.[1]);
  return years.every((y,i)=>y!==undefined && Number(y)===Number(years[0])-i);
}

export function derivePolicyInputs(s: CaseState): IssuerFinancials {
  const cap = num(s, "price_band_high");
  const postShares = issueTerms(s).shares;
  const profitKeys = ["pat_fy_latest_mn", "pat_fy_prior_mn", "pat_fy_prior2_mn"];
  const pats = profitKeys.map((k) => num(s, k));
  const promoterPost = num(s, "promoter_holding_post_pct");
  return {
    phase: "pre_bid",
    creditOutlook: normaliseOutlook(str(s,"credit_rating")),
    creditRating: normaliseRating(str(s, "credit_rating")?.replace(/([A-Z]) +-/g,"$1-")??null),
    postIssueMarketCapCr: cap !== null && postShares !== null ? (cap * postShares) / 1e7 : null,
    profitableLastThreeYears: !comparablePeriods(s,profitKeys) || pats.some((p) => p === null) ? null : pats.every((p) => p! > 0),
    postIssueFreeFloatPct: !s.isSample || promoterPost === null ? null : 100 - promoterPost,
    bankHoldingPct: s.isSample ? s.internal.bankHoldingPct : null,
    industryGroupAllotmentCr: s.isSample ? s.internal.proposedBidCr : null,
    acquisitionPriceRs: null,
    currentPriceRs: null,
  };
}

/** Deterministic metrics from reviewer-confirmed fields. RHP amounts are ₹ million; ₹ crore = million / 10. */
export function metricsFor(s: CaseState): CalculatedMetricRecord[] {
  const out: CalculatedMetricRecord[] = [];
  const m = (k: string) => num(s, k);
  const rev = m("revenue_fy_latest_mn"), revP = m("revenue_fy_prior_mn"), ebitda = m("ebitda_fy_latest_mn");
  const pat = m("pat_fy_latest_mn"), nw = m("net_worth_mn"), debt = m("total_borrowings_mn");
  const cap = m("price_band_high");
  const {shares, ofs, fresh, conflict} = issueTerms(s);
  const P = "latest full FY (restated)";
  const aligned=(metric:CalculatedMetricRecord,...keys:string[])=>{
    if(s.isSample)return metric;
    const periods=keys.map(k=>s.fields.find(f=>f.key===k)?.record.period?.trim().toUpperCase().replace(/ /g,""));
    if(!/^FY20[0-9]{2}$/.test(periods[0]??"")||periods.some(p=>p!==periods[0])){
      metric.result=null;
      metric.exceptionStatus="non_comparable_period";
    }else metric.period=(metric.period??P).replace(P,periods[0]!);
    return metric;
  };
  const freshAmount=m("fresh_amount_mn"),ofsAmount=m("ofs_amount_mn");
  if(freshAmount!==null && ofsAmount!==null && freshAmount>=0 && ofsAmount>=0)
    out.push({metric:"Maximum offer size",result:(freshAmount+ofsAmount)/10,formula:"(fresh + OFS ceilings in ₹ million) / 10",inputs:{fresh_amount_mn:freshAmount,ofs_amount_mn:ofsAmount},period:"IPO · RHP p.81",unit:"₹ crore",exceptionStatus:"ok"});
  const eps=m("diluted_eps");
  if(eps!==null&&cap!==null)
    out.push({metric:"Cap / reported diluted EPS",result:eps>0?cap/eps:null,formula:"Cap price / reported FY2026 diluted EPS",inputs:{priceCap:cap,diluted_eps:eps},period:"FY2026 · historical EPS",unit:"x",exceptionStatus:eps>0?"ok":eps===0?"division_by_zero":"negative_denominator"});
  if (!conflict && ofs !== null && fresh !== null && cap !== null)
    out.push({ metric: "Issue size at cap price", result: ((ofs + fresh) * cap) / 1e7, formula: "(OFS + fresh shares) × price cap / 1e7", inputs: { ofsShares: ofs, freshShares: fresh, priceCap: cap }, period: "IPO", unit: "₹ crore", exceptionStatus: "ok" });
  if (shares !== null && cap !== null)
    out.push({ metric: "Post-issue market cap at cap price", result: (shares * cap) / 1e7, formula: "post-issue shares × price cap / 1e7", inputs: { shares, priceCap: cap }, period: "IPO", unit: "₹ crore", exceptionStatus: "ok" });
  if (rev !== null && revP !== null) {
    const growth=revenueGrowthPct(rev,revP,P);
    if (!comparablePeriods(s,["revenue_fy_latest_mn","revenue_fy_prior_mn"])) {
      growth.exceptionStatus="non_comparable_period";growth.result=null;
    }
    out.push(growth);
  }
  if (ebitda !== null && rev !== null) out.push(aligned(ebitdaMarginPct(ebitda, rev, P),"ebitda_fy_latest_mn","revenue_fy_latest_mn"));
  if (pat !== null && rev !== null) out.push(aligned(netMarginPct(pat, rev, P),"pat_fy_latest_mn","revenue_fy_latest_mn"));
  if (debt !== null && nw !== null) out.push(aligned(debtToEquity(debt, nw, P),"total_borrowings_mn","net_worth_mn"));
  if (pat !== null && nw !== null) {
    const roe=aligned(returnOnEquityPct(pat,nw,P+" (closing equity)"),"pat_fy_latest_mn","net_worth_mn");
    out.push({...roe,formula:"net_profit / closing_equity * 100",inputs:{net_profit:pat,closing_equity:nw}});
  }
  if (eps===null && shares !== null && cap !== null && pat !== null) out.push(peRatio((shares * cap) / 1e7, pat / 10, `${P}, at cap price`));
  if (shares !== null && cap !== null && ebitda !== null && debt !== null)
    out.push(aligned(evToEbitda((shares * cap) / 1e7 + debt / 10, ebitda / 10, `${P}, at cap price, EV excl. cash`),"ebitda_fy_latest_mn","total_borrowings_mn"));
  return out;
}


export function policyChecks(s: CaseState): ComplianceTestRecord[] {
  const limits = s.internal.limits;
  const rows = runMandatoryPolicyChecks(derivePolicyInputs(s), {
    ...limits,
    issuerUtilisedCr: limits.issuerUtilisedCr + s.internal.proposedBidCr,
    annualUtilisedCr: limits.annualUtilisedCr + s.internal.proposedBidCr,
    exposureUtilisedCr: limits.exposureUtilisedCr + s.internal.proposedBidCr,
  });
  const snapshot=exposureView(s);
  if(snapshot&&!s.isSample){
    const [issuer,annual,aggregate,group]=snapshot.rows;
    const screened=runMandatoryPolicyChecks({...derivePolicyInputs(s),industryGroupAllotmentCr:group!.total/1e7},{
      issuerLimitCr:issuer!.limit/1e7,issuerUtilisedCr:issuer!.total/1e7,
      annualLimitCr:annual!.limit/1e7,annualUtilisedCr:annual!.total/1e7,
      exposureLimitCr:aggregate!.limit/1e7,exposureUtilisedCr:aggregate!.total/1e7
    });
    for(const i of [5,7,8,9])screened[i]!.policyClause+=" · "+snapshot.asOf+" · "+snapshot.source;
    const h=snapshot.ownership;
    if(h){
      for(const [index,result] of [[3,h.publicFloat],[4,h.bank]] as const){
        const row=screened[index]!;
        if(h.error){row.actualValue=h.error;row.status="manual_review"}
        else if(result){row.actualValue=result.actual;row.status=result.pass?"pass":"fail"}
        else continue;
        row.policyClause+=" · "+snapshot.asOf+" · "+h.source+(index===4?" · existing plus larger full allotment":" · disclosed free float");
      }
    }
    return screened;
  }
  // Source case has no verified internal exposure report. Never publish placeholder utilization as fact.
  if (!s.isSample) for (const row of rows.slice(7)) {
    row.actualValue = null; row.threshold = "Exposure report required"; row.status = "manual_review";
  }
  return rows;
}

export function gate(s: CaseState) {
  const open = s.exceptions.filter((e) => !e.resolved);
  const checks = policyChecks(s);
  return { ...canGenerateFinalNote(checks, open.length, {chainBrokenAt:verifyChain(s.audit), simulated:s.isSample}), openExceptions: open.length, checks:[...checks,...policyComparison(s,derivePolicyInputs(s))], chainBrokenAt: verifyChain(s.audit) };
}

export class ReviewError extends Error {}

/**
 * A reviewer resolves one exception. Value may be empty only to accept a non-critical field as unavailable.
 * The rationale is mandatory and goes into the hash-chained audit log.
 */
export function resolveException(s: CaseState, id: string, reviewer: string, value: string, rationale: string, now = new Date().toISOString(), locator = ""): CaseState {
  // Optional single-source statement readings enter review only on analyst action.
  if(id.startsWith("EXC-statement_")&&!s.exceptions.some(e=>e.id===id)){
    const key=id.slice(4);
    const f=s.fields.find(f=>f.key===key);
    if(f?.record.validationStatus==="flagged"&&s.upload?.statementEvidence?.[key]?.length){
      if(!value.trim())throw new ReviewError("Enter the amount or leave the fact flagged.");
      s={...s,exceptions:[...s.exceptions,{id,relatedField:f.record.fieldName,kind:"low_confidence",resolved:false,severity:"non_critical",description:"Single-source financial statement reading."}]};
    }
  }
  const exc = s.exceptions.find((e) => e.id === id);
  if (!exc) throw new ReviewError(`No exception ${id}.`);
  if (exc.resolved) throw new ReviewError(`${id} is already resolved.`);
  if (reviewer.trim().length < 2) throw new ReviewError("Reviewer name is required.");
  if (rationale.trim().length < 15) throw new ReviewError("Write a rationale (at least 15 characters) — it goes into the audit log.");
  const trimmed = value.trim();
  if (!trimmed && exc.severity === "critical") throw new ReviewError("A critical field needs a value from the source document.");

  const key = id.replace(/^EXC-/, "");
  const field = s.fields.find((f) => f.key === key);
  const candidate=s.upload?.candidates[key];
  const before = field?.record.value ?? null;
  const numeric = ["₹ crore", "₹ million", "₹/share", "shares", "%", "investors"].includes(field?.record.unit ?? "");
  const newValue: string | number | null = !trimmed ? null : numeric && Number.isFinite(Number(trimmed.replace(/,/g, ""))) ? Number(trimmed.replace(/,/g, "")) : trimmed;
  if (numeric && trimmed && typeof newValue !== "number") throw new ReviewError("Enter a finite numeric value.");
  if (typeof newValue === "number") {
    if (field?.record.unit === "shares" && (!Number.isSafeInteger(newValue) || newValue < 0)) throw new ReviewError("Use a whole, nonnegative share count.");
    if (key.startsWith("price_band_") && newValue <= 0) throw new ReviewError("Price must be positive.");
    if (key.includes("holding") && (newValue<0 || newValue>100)) throw new ReviewError("Holding must be between 0 and 100%.");
  }
  // If the reviewer accepted the agent's suggested value, the field keeps the snapshot as its source.
  const sug = exc.suggestion?.status === "agreed" ? exc.suggestion.candidates.find((c) => newValue !== null && String(c.value) === String(newValue)) : undefined;

  if (newValue !== null && !s.isSample && !sug && locator.trim().length < 5)
    throw new ReviewError("Include the source file and page, section or dated notice.");
  const evidence=candidate?.alternatives??(candidate?[candidate]:[]);
  const selected=evidence.find(c=>c.value!==undefined&&String(c.value)===String(newValue)&&locator.trim()==="RHP p."+c.page);
  if((candidate?.alternatives||key.startsWith("statement_"))&&newValue!==null&&!selected&&/^RHP p\.\d+$/.test(locator.trim()))
    throw new ReviewError("That page does not support this reading. Select a listed value or cite the corrected source and section.");
  const fields = s.fields.map((f) =>
    f.key === key
      ? {
          ...f,
          quote: selected ? selected.quote : sug ? sug.quote : rationale,
          record: {
            ...f.record,
            period:selected?.period??(candidate?.alternatives?null:f.record.period),
            value: newValue,
            validationStatus: newValue === null ? ("unavailable" as const) : ("verified" as const),
            sourceFile: selected?s.sourceFile:sug ? sug.url : locator.trim() || "Manual review",
            pageOrSection: selected?"p."+selected.page+" · reviewer "+reviewer:sug
              ? `${sug.domain} snapshot ${sug.snapshotId} §${sug.section}, retrieved ${sug.retrievedAt.slice(0, 16).replace("T", " ")} UTC · accepted by ${reviewer}`
              : `reviewer: ${reviewer}`,
            confidence: sug ? f.record.confidence : 0,
          },
        }
      : f
  );
  const updated = {...s, fields};
  const lo = num(updated, "price_band_low"), hi = num(updated, "price_band_high");
  if (lo !== null && hi !== null && lo > hi) throw new ReviewError("Floor cannot exceed cap.");
  if (issueTerms(updated).conflict) throw new ReviewError("Issue structure conflicts with share counts.");
  const exceptions = s.exceptions.map((e) =>
    e.id === id ? { ...e, resolved: true, resolution: { reviewer, selectedValue: newValue ?? "accepted as unavailable", rationale, timestamp: now } } : e
  );
  const audit = appendEvent(s.audit, {
    actor: reviewer,
    action: `resolved ${id} (${exc.relatedField ?? key})`,
    timestamp: now,
    beforeValue: before,
    afterValue: newValue,
    reason: locator.trim() ? locator.trim()+" · "+rationale : rationale,
  });
  // A change to price evidence also retires the earlier saved comparison.
  return { ...s, fields, exceptions, audit, exposureSnapshot:key.startsWith("price_band_")?undefined:s.exposureSnapshot, scenario: key.startsWith("price_band_") ? undefined : s.scenario, approval: null };
}

export function approve(s: CaseState, reviewer: string, recommendation: string, now = new Date().toISOString()): CaseState {
  const g = gate(s);
  if (!g.canGenerate) throw new ReviewError(`Gate closed: ${g.reason}`);
  if (g.chainBrokenAt !== null) throw new ReviewError(`Audit log tampered at entry ${g.chainBrokenAt}.`);
  if (reviewer.trim().length < 2 || recommendation.trim().length < 20) throw new ReviewError("Reviewer name and a recommendation (20+ characters) are required.");
  // Maker–checker (four-eyes): whoever prepared the working cannot approve it.
  const makers = new Set(s.exceptions.filter((e) => e.resolution).map((e) => e.resolution!.reviewer.trim().toLowerCase()));
  for (const e of s.audit) if (["saved bid scenario","attached exposure snapshot","attached market snapshot","accepted anchor letter","accepted price band"].includes(e.action)) makers.add(e.actor.trim().toLowerCase());
  if (makers.has(reviewer.trim().toLowerCase())) throw new ReviewError(`Maker–checker: ${reviewer} resolved exceptions on this case, so a different person must approve it.`);
  const audit = appendEvent(s.audit, { actor: reviewer, action: "approved IC Note for generation", timestamp: now, afterValue: recommendation, reason: "gate open: all exceptions resolved, all checks determinate" });
  return { ...s, audit, approval: { reviewer, recommendation, timestamp: now } };
}

export function saveScenario(s:CaseState, data:unknown, reviewer:string, now=new Date().toISOString()):CaseState {
  const parsed = scenarioSchema.safeParse(data);
  if (!parsed.success) throw new ReviewError(parsed.error.issues[0]?.message ?? "Invalid inputs");
  if (reviewer.trim().length<2) throw new ReviewError("Enter a reviewer name.");
  if (verifyChain(s.audit)!==null) throw new ReviewError("Audit log tampered.");
  const scenario=parsed.data;
  const audit=appendEvent(s.audit,{actor:reviewer.trim(),timestamp:now,action:"saved bid scenario",
    beforeValue:s.scenario ? JSON.stringify(s.scenario) : null, afterValue:JSON.stringify(scenario),
    reason:"Illustrative full-allotment comparison. Source: "+scenario.source+" as of "+scenario.asOf});
  return {...s, scenario, exposureSnapshot:undefined,audit, approval:null};
}

export function saveMarket(s:CaseState,data:unknown,reviewer:string,now=new Date().toISOString()):CaseState{
  const r=marketSchema.safeParse(data);
  if (!r.success) throw new ReviewError(r.error.issues.map(e=>e.path.join(".")+" "+e.message).slice(0,3).join("; "));
  if (reviewer.trim().length<2) throw new ReviewError("Enter a reviewer name.");
  if (verifyChain(s.audit)!==null) throw new ReviewError("Audit log tampered.");
  if (r.data.synthetic && !s.isSample) throw new ReviewError("Synthetic snapshots are preview only.");
  if (r.data.issuerName.trim().toLowerCase()!==s.issuerName.trim().toLowerCase()) throw new ReviewError("Snapshot belongs to another issuer.");
  const market=r.data;
  if(market.anchors && s.anchorNotice)throw new ReviewError("An accepted anchor letter already supplies these allocations. Import only peer data here.");
  const audit=appendEvent(s.audit,{actor:reviewer.trim(),timestamp:now,action:"attached market snapshot",beforeValue:s.market?JSON.stringify(s.market):null,
    afterValue:JSON.stringify(market),reason:"Manual market evidence as of "+market.asOf});
  return {...s,market,audit,approval:null};
}

export function saveExposure(s:CaseState,data:unknown,reviewer:string,now=new Date().toISOString()):CaseState{
 if(s.isSample||!s.scenario||!s.filing)throw new ReviewError("Accept a price notice and save a bid comparison first.");
 if(!reviewer.trim()||reviewer.trim().length<2||verifyChain(s.audit)!==null)throw new ReviewError("Check reviewer and audit integrity.");
 const checked=exposureSchema.safeParse(data);
 if(!checked.success)throw new ReviewError(checked.error.issues.slice(0,3).map(e=>e.path.join(".")+" "+e.message).join(", "));
 const x=checked.data,b=s.scenario;
 if(x.issuerName!==s.issuerName||x.asOf!==b.asOf||x.asOf>now.slice(0,10)||x.asOf<s.filing.asOf)throw new ReviewError("Match issuer and comparison date. Dates must be on or after the notice and no later than today.");
 if(b.floor!==s.filing.floor||b.cap!==s.filing.cap||b.lot!==s.filing.lot)throw new ReviewError("Use the accepted floor, cap and lot size.");
 const v=exposureView({...s,exposureSnapshot:x})!;
 if(v.ownership?.error)throw new ReviewError(v.ownership.error);
 if(v.stress<=0)throw new ReviewError("Size at least one lot before screening.");
 const audit=appendEvent(s.audit,{actor:reviewer.trim(),timestamp:now,action:"attached exposure snapshot",
 beforeValue:s.exposureSnapshot?JSON.stringify(s.exposureSnapshot):null,afterValue:JSON.stringify(x),
 reason:"UC2 screening using higher floor or cap cash, in INR. "+x.source});
 return {...s,exposureSnapshot:x,audit,approval:null};
}
