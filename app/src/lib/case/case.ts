// One IPO review case: extracted fields → derived policy inputs → deterministic checks → gate.
// Pure functions; the UI and API routes only call these.
import type { CalculatedMetricRecord, ComplianceTestRecord, Exception, ExtractedFieldRecord } from "../calc-engine/types";
import { debtToEquity, ebitdaMarginPct, evToEbitda, netMarginPct, peRatio, returnOnEquityPct, revenueGrowthPct } from "../calc-engine/financial-metrics";
import { canGenerateFinalNote, runMandatoryPolicyChecks, type ExposureLimits, type IssuerFinancials } from "../calc-engine/policy-rules";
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

export interface CaseState {
  issuerName: string;
  sourceFile: string;
  isSample: boolean;
  fields: CaseField[];
  internal: InternalInputs;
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
  const v = s.fields.find((f) => f.key === key)?.record.value;
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const str = (s: CaseState, key: string): string | null => {
  const v = s.fields.find((f) => f.key === key)?.record.value;
  return v === null || v === undefined || v === "" ? null : String(v);
};

/** Ratings arrive as e.g. "CARE A-; Stable" — keep the letter grade only. */
export function normaliseRating(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.toUpperCase().match(/\b(AAA|AA\+|AA-|AA|A\+|A-|A|BBB\+|BBB-|BBB|BB\+|BB-|BB|B\+|B-|B|CCC|CC|C|D)(?![A-Z])/);
  return m ? m[1]! : null;
}

export function derivePolicyInputs(s: CaseState): IssuerFinancials {
  const cap = num(s, "price_band_high");
  const postShares = num(s, "post_issue_shares") ?? num(s, "pre_issue_shares"); // pure OFS: share count unchanged
  const pats = ["pat_fy_latest_mn", "pat_fy_prior_mn", "pat_fy_prior2_mn"].map((k) => num(s, k));
  const promoterPost = num(s, "promoter_holding_post_pct");
  return {
    creditRating: normaliseRating(str(s, "credit_rating")),
    postIssueMarketCapCr: cap !== null && postShares !== null ? Math.round(((cap * postShares) / 1e7) * 100) / 100 : null,
    profitableLastThreeYears: pats.some((p) => p === null) ? null : pats.every((p) => p! > 0),
    postIssueFreeFloatPct: promoterPost === null ? null : Math.round((100 - promoterPost) * 100) / 100,
    bankHoldingPct: s.internal.bankHoldingPct,
    industryGroupAllotmentCr: s.internal.proposedBidCr,
    // at bid time the acquisition price is the bid price; stop-loss is then monitored after listing
    acquisitionPriceRs: cap,
    currentPriceRs: cap,
  };
}

/** Deterministic metrics from reviewer-confirmed fields. RHP amounts are ₹ million; ₹ crore = million / 10. */
export function metricsFor(s: CaseState): CalculatedMetricRecord[] {
  const out: CalculatedMetricRecord[] = [];
  const m = (k: string) => num(s, k);
  const rev = m("revenue_fy_latest_mn"), revP = m("revenue_fy_prior_mn"), ebitda = m("ebitda_fy_latest_mn");
  const pat = m("pat_fy_latest_mn"), nw = m("net_worth_mn"), debt = m("total_borrowings_mn");
  const cap = m("price_band_high");
  const shares = m("post_issue_shares") ?? m("pre_issue_shares");
  const ofs = m("ofs_shares");
  const P = "latest full FY (restated)";
  if (ofs !== null && cap !== null)
    out.push({ metric: "Issue size at cap price", result: round2((ofs * cap) / 1e7), formula: "OFS shares × price cap / 1e7", inputs: { ofsShares: ofs, priceCap: cap }, period: "IPO", unit: "₹ crore", exceptionStatus: "ok" });
  if (shares !== null && cap !== null)
    out.push({ metric: "Post-issue market cap at cap price", result: round2((shares * cap) / 1e7), formula: "post-issue shares × price cap / 1e7", inputs: { shares, priceCap: cap }, period: "IPO", unit: "₹ crore", exceptionStatus: "ok" });
  if (rev !== null && revP !== null) out.push(revenueGrowthPct(rev, revP, P));
  if (ebitda !== null && rev !== null) out.push(ebitdaMarginPct(ebitda, rev, P));
  if (pat !== null && rev !== null) out.push(netMarginPct(pat, rev, P));
  if (debt !== null && nw !== null) out.push(debtToEquity(debt, nw, P));
  if (pat !== null && nw !== null) out.push(returnOnEquityPct(pat, nw, `${P} (closing equity)`));
  if (shares !== null && cap !== null && pat !== null) out.push(peRatio((shares * cap) / 1e7, pat / 10, `${P}, at cap price`));
  if (shares !== null && cap !== null && ebitda !== null && debt !== null)
    out.push(evToEbitda((shares * cap) / 1e7 + debt / 10, ebitda / 10, `${P}, at cap price, EV excl. cash`));
  return out;
}
const round2 = (n: number) => Math.round(n * 100) / 100;

export function policyChecks(s: CaseState): ComplianceTestRecord[] {
  const limits = s.internal.limits;
  return runMandatoryPolicyChecks(derivePolicyInputs(s), {
    ...limits,
    issuerUtilisedCr: limits.issuerUtilisedCr + s.internal.proposedBidCr,
    annualUtilisedCr: limits.annualUtilisedCr + s.internal.proposedBidCr,
    exposureUtilisedCr: limits.exposureUtilisedCr + s.internal.proposedBidCr,
  });
}

export function gate(s: CaseState) {
  const open = s.exceptions.filter((e) => !e.resolved);
  const checks = policyChecks(s);
  return { ...canGenerateFinalNote(checks, open.length), openExceptions: open.length, checks, chainBrokenAt: verifyChain(s.audit) };
}

export class ReviewError extends Error {}

/**
 * A reviewer resolves one exception. Value may be empty only to accept a non-critical field as unavailable.
 * The rationale is mandatory and goes into the hash-chained audit log.
 */
export function resolveException(s: CaseState, id: string, reviewer: string, value: string, rationale: string, now = new Date().toISOString()): CaseState {
  const exc = s.exceptions.find((e) => e.id === id);
  if (!exc) throw new ReviewError(`No exception ${id}.`);
  if (exc.resolved) throw new ReviewError(`${id} is already resolved.`);
  if (reviewer.trim().length < 2) throw new ReviewError("Reviewer name is required.");
  if (rationale.trim().length < 15) throw new ReviewError("Write a rationale (at least 15 characters) — it goes into the audit log.");
  const trimmed = value.trim();
  if (!trimmed && exc.severity === "critical") throw new ReviewError("A critical field needs a value from the source document.");

  const key = id.replace(/^EXC-/, "");
  const field = s.fields.find((f) => f.key === key);
  const before = field?.record.value ?? null;
  const numeric = ["₹ crore", "₹ million", "₹/share", "shares", "%", "investors"].includes(field?.record.unit ?? "");
  const newValue: string | number | null = !trimmed ? null : numeric && Number.isFinite(Number(trimmed.replace(/,/g, ""))) ? Number(trimmed.replace(/,/g, "")) : trimmed;
  // If the reviewer accepted the agent's suggested value, the field keeps the snapshot as its source.
  const sug = exc.suggestion?.status === "agreed" ? exc.suggestion.candidates.find((c) => newValue !== null && String(c.value) === String(newValue)) : undefined;

  const fields = s.fields.map((f) =>
    f.key === key
      ? {
          ...f,
          quote: sug ? sug.quote : rationale,
          record: {
            ...f.record,
            value: newValue,
            validationStatus: newValue === null ? ("unavailable" as const) : ("verified" as const),
            sourceFile: sug ? sug.url : f.record.sourceFile,
            pageOrSection: sug
              ? `${sug.domain} snapshot ${sug.snapshotId} §${sug.section}, retrieved ${sug.retrievedAt.slice(0, 16).replace("T", " ")} UTC · accepted by ${reviewer}`
              : `reviewer: ${reviewer}`,
            confidence: 1,
          },
        }
      : f
  );
  const exceptions = s.exceptions.map((e) =>
    e.id === id ? { ...e, resolved: true, resolution: { reviewer, selectedValue: newValue ?? "accepted as unavailable", rationale, timestamp: now } } : e
  );
  const audit = appendEvent(s.audit, {
    actor: reviewer,
    action: `resolved ${id} (${exc.relatedField ?? key})`,
    timestamp: now,
    beforeValue: before,
    afterValue: newValue,
    reason: rationale,
  });
  // any change to inputs voids a previous approval
  return { ...s, fields, exceptions, audit, approval: null };
}

export function approve(s: CaseState, reviewer: string, recommendation: string, now = new Date().toISOString()): CaseState {
  const g = gate(s);
  if (!g.canGenerate) throw new ReviewError(`Gate closed: ${g.reason}`);
  if (g.chainBrokenAt !== null) throw new ReviewError(`Audit log tampered at entry ${g.chainBrokenAt}.`);
  if (reviewer.trim().length < 2 || recommendation.trim().length < 20) throw new ReviewError("Reviewer name and a recommendation (20+ characters) are required.");
  // Maker–checker (four-eyes): whoever prepared the working cannot approve it.
  const makers = new Set(s.exceptions.filter((e) => e.resolution).map((e) => e.resolution!.reviewer.trim().toLowerCase()));
  if (makers.has(reviewer.trim().toLowerCase())) throw new ReviewError(`Maker–checker: ${reviewer} resolved exceptions on this case, so a different person must approve it.`);
  const audit = appendEvent(s.audit, { actor: reviewer, action: "approved IC Note for generation", timestamp: now, afterValue: recommendation, reason: "gate open: all exceptions resolved, all checks determinate" });
  return { ...s, audit, approval: { reviewer, recommendation, timestamp: now } };
}
