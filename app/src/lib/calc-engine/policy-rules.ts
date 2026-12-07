// The seven mandatory Investment Policy checks, encoded as deterministic code —
// never an LLM judgment call. Source: AUreka PS2 brief, Task 4.
// Each check cites its (redacted) policy clause so the IC Note can show "why" per rubric row
// "Source traceability 15%" and "Policy compliance 15%".
//
// NOTE: clause labels below ("Clause X.Y") are placeholders until the real redacted
// Investment Policy extract (scanned, 13 pages) is available from the hackathon's input
// package. Replace POLICY_CLAUSE_REFS once that document is in hand — do not invent
// real clause numbers before then.

import type { ComplianceTestRecord, ComplianceStatus } from "./types";

export interface IssuerFinancials {
  creditRating: string | null; // e.g. "BBB-", "BBB", "A-"
  postIssueMarketCapCr: number | null; // in ₹ crore
  profitableLastThreeYears: boolean | null;
  postIssueFreeFloatPct: number | null;
  bankHoldingPct: number | null; // AU Bank's own holding in the issuer, if any
  industryGroupAllotmentCr: number | null; // concentration within one industry/group
  acquisitionPriceRs: number | null;
  currentPriceRs: number | null;
}

export interface ExposureLimits {
  issuerLimitCr: number;
  issuerUtilisedCr: number;
  annualLimitCr: number;
  annualUtilisedCr: number;
  exposureLimitCr: number;
  exposureUtilisedCr: number;
}

const POLICY_CLAUSE_REFS = {
  creditRating: "Investment Policy §[TBD] — Minimum Credit Rating",
  marketCap: "Investment Policy §[TBD] — Minimum Post-Issue Market Capitalisation",
  profitability: "Investment Policy §[TBD] — Profitability Track Record",
  freeFloat: "Investment Policy §[TBD] — Minimum Post-Issue Free Float",
  bankHolding: "Investment Policy §[TBD] — Maximum Bank Holding",
  concentration: "Investment Policy §[TBD] — Industry/Group Concentration Limit",
  stopLoss: "Investment Policy §[TBD] — Stop-Loss Trigger",
  issuerLimit: "Investment Policy §[TBD] — Issuer Exposure Limit",
  annualLimit: "Investment Policy §[TBD] — Annual Investment Limit",
  exposureLimit: "Investment Policy §[TBD] — Aggregate Exposure Limit",
} as const;

/** Minimum acceptable rating is BBB− stable; anything below fails. */
const RATING_ORDER = ["D", "C", "CC", "CCC", "B-", "B", "B+", "BB-", "BB", "BB+", "BBB-", "BBB", "BBB+", "A-", "A", "A+", "AA-", "AA", "AA+", "AAA"];

function ratingAtLeast(rating: string | null, minimum: string): ComplianceStatus {
  if (!rating) return "manual_review";
  const idx = RATING_ORDER.indexOf(rating.toUpperCase());
  const minIdx = RATING_ORDER.indexOf(minimum.toUpperCase());
  if (idx === -1 || minIdx === -1) return "manual_review";
  return idx >= minIdx ? "pass" : "fail";
}

/**
 * Runs the seven mandatory checks plus issuer/annual/exposure limit utilisation.
 * Never silently passes on missing/uncertain input — returns "manual_review" instead.
 */
export function runMandatoryPolicyChecks(
  f: IssuerFinancials,
  limits: ExposureLimits
): ComplianceTestRecord[] {
  const records: ComplianceTestRecord[] = [];

  records.push({
    rule: "Minimum credit rating BBB− stable",
    policyClause: POLICY_CLAUSE_REFS.creditRating,
    threshold: "BBB- or better",
    actualValue: f.creditRating,
    status: ratingAtLeast(f.creditRating, "BBB-"),
  });

  records.push({
    rule: "Post-issue market cap ≥ ₹2,000 crore",
    policyClause: POLICY_CLAUSE_REFS.marketCap,
    threshold: "₹2,000 crore",
    actualValue: f.postIssueMarketCapCr,
    status:
      f.postIssueMarketCapCr == null
        ? "manual_review"
        : f.postIssueMarketCapCr >= 2000
        ? "pass"
        : "fail",
  });

  records.push({
    rule: "Profitable in each of the preceding three years",
    policyClause: POLICY_CLAUSE_REFS.profitability,
    threshold: "Profitable, FY-1 to FY-3",
    actualValue: f.profitableLastThreeYears == null ? null : String(f.profitableLastThreeYears),
    status:
      f.profitableLastThreeYears == null
        ? "manual_review"
        : f.profitableLastThreeYears
        ? "pass"
        : "fail",
  });

  records.push({
    rule: "Post-issue free float ≥ 10%",
    policyClause: POLICY_CLAUSE_REFS.freeFloat,
    threshold: "10%",
    actualValue: f.postIssueFreeFloatPct,
    status:
      f.postIssueFreeFloatPct == null
        ? "manual_review"
        : f.postIssueFreeFloatPct >= 10
        ? "pass"
        : "fail",
  });

  records.push({
    rule: "Bank holding in issuer < 1%",
    policyClause: POLICY_CLAUSE_REFS.bankHolding,
    threshold: "< 1%",
    actualValue: f.bankHoldingPct,
    status:
      f.bankHoldingPct == null ? "manual_review" : f.bankHoldingPct < 1 ? "pass" : "fail",
  });

  records.push({
    rule: "Industry/group allotment concentration ≤ ₹50 crore",
    policyClause: POLICY_CLAUSE_REFS.concentration,
    threshold: "₹50 crore",
    actualValue: f.industryGroupAllotmentCr,
    status:
      f.industryGroupAllotmentCr == null
        ? "manual_review"
        : f.industryGroupAllotmentCr <= 50
        ? "pass"
        : "fail",
  });

  // 5% stop-loss from acquisition price: conditional, not a straight pass/fail —
  // the brief says "stop-loss", i.e. a live trigger, not a one-time eligibility gate.
  if (f.acquisitionPriceRs == null || f.currentPriceRs == null) {
    records.push({
      rule: "5% stop-loss from acquisition price",
      policyClause: POLICY_CLAUSE_REFS.stopLoss,
      threshold: "Current price ≥ 95% of acquisition price",
      actualValue: null,
      status: "manual_review",
    });
  } else {
    const dropPct = ((f.acquisitionPriceRs - f.currentPriceRs) / f.acquisitionPriceRs) * 100;
    records.push({
      rule: "5% stop-loss from acquisition price",
      policyClause: POLICY_CLAUSE_REFS.stopLoss,
      threshold: "Drop ≤ 5%",
      actualValue: `${dropPct.toFixed(2)}% drop`,
      status: dropPct > 5 ? "fail" : dropPct > 0 ? "conditional" : "pass",
    });
  }

  records.push(utilisationCheck("Issuer exposure limit", POLICY_CLAUSE_REFS.issuerLimit, limits.issuerLimitCr, limits.issuerUtilisedCr));
  records.push(utilisationCheck("Annual investment limit", POLICY_CLAUSE_REFS.annualLimit, limits.annualLimitCr, limits.annualUtilisedCr));
  records.push(utilisationCheck("Aggregate exposure limit", POLICY_CLAUSE_REFS.exposureLimit, limits.exposureLimitCr, limits.exposureUtilisedCr));

  return records;
}

function utilisationCheck(rule: string, clause: string, limitCr: number, utilisedCr: number): ComplianceTestRecord {
  const headroomCr = limitCr - utilisedCr;
  return {
    rule,
    policyClause: clause,
    threshold: `≤ ₹${limitCr.toLocaleString("en-IN")} crore`,
    actualValue: `₹${utilisedCr.toLocaleString("en-IN")} crore utilised (headroom ₹${headroomCr.toLocaleString("en-IN")} crore)`,
    status: headroomCr < 0 ? "fail" : headroomCr === 0 ? "conditional" : "pass",
  };
}

/** Gate logic for the demo's hero moment: block note generation while exceptions are open. */
export function canGenerateFinalNote(
  complianceRecords: ComplianceTestRecord[],
  unresolvedExceptionCount: number
): { canGenerate: boolean; reason: string } {
  if (unresolvedExceptionCount > 0) {
    return {
      canGenerate: false,
      reason: `${unresolvedExceptionCount} exception(s) unresolved — cannot proceed until each is reviewed and resolved with a recorded rationale.`,
    };
  }
  const needsReview = complianceRecords.filter((r) => r.status === "manual_review");
  if (needsReview.length > 0) {
    return {
      canGenerate: false,
      reason: `${needsReview.length} policy check(s) require manual review: ${needsReview.map((r) => r.rule).join(", ")}.`,
    };
  }
  return { canGenerate: true, reason: "All exceptions resolved and all policy checks determinate." };
}
