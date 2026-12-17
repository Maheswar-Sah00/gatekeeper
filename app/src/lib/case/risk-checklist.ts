// Analyst risk checklist for the IC Note "Risks" section. Plain rules over reviewer-confirmed fields;
// each item cites where its inputs came from. Thresholds are reviewer-configurable, not policy.
import { comparablePeriods,issueTerms, type CaseState } from "./case";

export interface RiskItem {
  id: string;
  check: string;
  triggered: boolean;
  text: string;
  sourceCitation: string;
}

export const RISK_THRESHOLDS = { revenueDeclinePct: 10, peAtCap: 50, customerConcentrationPct: 25, lowPromoterPct: 26 };

export function riskChecklist(s: CaseState): RiskItem[] {
  const f = (k: string) => s.fields.find((x) => x.key === k && x.record.validationStatus === "verified");
  const n = (k: string) => {
    const v = f(k)?.record.value;
    const x = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
    return v === null || v === undefined || v === "" || !Number.isFinite(x) ? null : x;
  };
  const src = (...ks: string[]) => ks.map((k) => `${f(k)?.record.fieldName ?? k}: ${f(k)?.record.pageOrSection ?? "—"}`).join("; ");
  const out: RiskItem[] = [];
  const T = RISK_THRESHOLDS;
  const audit=f("auditor_qualifications");
  if(audit&&/have not been paid till/i.test(String(audit.record.value)))out.push({
    id:"unpaid_dues",check:"Statutory dues outstanding at reporting date",triggered:true,
    text:"The auditor disclosed unpaid statutory dues at the reporting date. Obtain evidence of subsequent settlement before clearance.",
    sourceCitation:src("auditor_qualifications")
  });

  const rev = n("revenue_fy_latest_mn"), revP = n("revenue_fy_prior_mn");
  if (rev !== null && revP !== null && revP > 0 && comparablePeriods(s,["revenue_fy_latest_mn","revenue_fy_prior_mn"])) {
    const g = ((rev - revP) / revP) * 100;
    out.push({ id: "revenue_trend", check: `Revenue decline ≥ ${T.revenueDeclinePct}% YoY`, triggered: g <= -T.revenueDeclinePct,
      text: `Revenue from operations moved ${g.toFixed(1)}% year on year (₹${revP.toLocaleString("en-IN")}m → ₹${rev.toLocaleString("en-IN")}m).`, sourceCitation: src("revenue_fy_latest_mn") });
  }
  const stub = n("pat_stub_mn");
  if (stub !== null) {
    out.push({ id: "stub_loss", check: "Loss in the latest interim period", triggered: stub < 0,
      text: `${String(f("stub_period")?.record.value ?? "Latest interim period")}: restated ${stub < 0 ? "loss" : "profit"} of ₹${Math.abs(stub).toLocaleString("en-IN")}m.`, sourceCitation: src("pat_stub_mn") });
  }
  const cap = n("price_band_high"), shares = issueTerms(s).shares, pat = n("pat_fy_latest_mn");
  if (cap !== null && shares !== null && pat !== null && pat > 0) {
    const pe = (shares * cap) / 1e6 / pat; // ₹ million market cap / ₹ million PAT
    out.push({ id: "valuation", check: `P/E at cap above ${T.peAtCap}x`, triggered: pe > T.peAtCap,
      text: `At the ₹${cap} cap the issue values the company at ${pe.toFixed(1)}x latest full-year earnings.`, sourceCitation: src("price_band_high", "post_issue_shares", "pre_issue_shares", "fresh_issue_shares", "pat_fy_latest_mn") });
  }
  // Look across every disclosed period: one quiet year can hide a dependence that returns the next quarter.
  const basis=f("top_customer_concentration_pct")?.record.period?.includes("product sales")?"product sales":"revenue";
  const custs = ([["latest FY", "top_customer_concentration_pct"], ["prior FY", "top_customer_pct_fy_prior"], ["latest interim", "top_customer_pct_stub"]] as const)
    .map(([label, k]) => ({ label, k, v: n(k) }))
    .filter((x) => x.v !== null) as { label: string; k: string; v: number }[];
  if (custs.length) {
    const worst = custs.reduce((a, b) => (b.v > a.v ? b : a));
    out.push({ id: "customer_concentration", check: `Largest customer ≥ ${T.customerConcentrationPct}% of ${basis} in any period`, triggered: worst.v >= T.customerConcentrationPct,
      text: `Largest customer: ${custs.map((c) => `${c.v}% (${c.label})`).join(", ")}.`, sourceCitation: src(...custs.map((c) => c.k)) });
  }
  const pledge = n("promoter_pledge_pct");
  if(pledge!==null)out.push({ id: "pledge", check: "Promoter shares pledged", triggered: pledge !== null && pledge > 0,
    text: pledge === null ? `Pledge disclosure: ${String(f("promoter_pledge_pct")?.record.value ?? "not confirmed")}.` : `${pledge}% of promoter shares pledged at the disclosed date.`, sourceCitation: src("promoter_pledge_pct") });
  const prom = n("promoter_holding_pre_pct");
  if (prom !== null) out.push({ id: "promoter_holding", check: `Promoter holding below ${T.lowPromoterPct}%`, triggered: prom < T.lowPromoterPct,
    text: `Promoters and promoter group hold ${prom}% pre-offer; check who controls key decisions after listing.`, sourceCitation: src("promoter_holding_pre_pct") });
  const type = String(f("issue_type")?.record.value ?? "");
  if (issueTerms(s).fresh === 0 && /^(pure )?(offer for sale|ofs)( only)?$/i.test(type)) out.push({ id: "pure_ofs", check: "Company receives no proceeds (pure OFS)", triggered: true,
    text: "The offer is entirely an offer for sale: proceeds go to the selling shareholders, not the company.", sourceCitation: src("issue_type", "objects_of_issue") });
  return out;
}
