// Provisional checks from themes/UC2_IPO_Note_Automation.md, Task 4.
// No approved Investment Policy version is installed. Real cases remain draft-only.
import type { ComplianceTestRecord, ComplianceStatus } from "./types";

export interface IssuerFinancials {
  creditRating: string | null;
  creditOutlook?: string | null;
  postIssueMarketCapCr: number | null;
  profitableLastThreeYears: boolean | null;
  postIssueFreeFloatPct: number | null;
  bankHoldingPct: number | null;
  industryGroupAllotmentCr: number | null;
  phase?: "pre_bid" | "post_acquisition";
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

const RATING_ORDER = ["D", "C", "CC", "CCC", "B-", "B", "B+", "BB-", "BB", "BB+", "BBB-", "BBB", "BBB+", "A-", "A", "A+", "AA-", "AA", "AA+", "AAA"];
const STOP_LOSS = "5% stop-loss from acquisition price";
const PRE_BID = "Pending acquisition. Monitor from actual acquisition price after allotment.";

export function normaliseOutlook(raw: string | null): string | null {
  if (!raw || /\b(?:watch|withdrawn|not|unstable|suspended|provisional)\b/i.test(raw)) return null;
  const terms = raw.toLowerCase().match(/\b(stable|positive|negative|developing)\b/g);
  return terms?.length === 1 ? terms[0]! : null;
}

function ratingStatus(f: IssuerFinancials): ComplianceStatus {
  const rating = f.creditRating?.trim().toUpperCase().replace(/−/g, "-") ?? "";
  const idx = RATING_ORDER.indexOf(rating);
  if (idx === -1) return "manual_review";
  if (idx < RATING_ORDER.indexOf("BBB-")) return "fail";
  // The brief does not define equivalence for other outlooks.
  return f.creditOutlook?.trim().toLowerCase() === "stable" ? "pass" : "manual_review";
}

function valid(value: number | null, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

function screen(value: number | null, test: (n: number) => boolean, max?: number): ComplianceStatus {
  return !valid(value, max) ? "manual_review" : test(value) ? "pass" : "fail";
}

function check(rule: string, source: string, threshold: string, value: string | number | null, status: ComplianceStatus): ComplianceTestRecord {
  return {
    rule,
    policyClause: `UC2 brief · Task 4 · ${source} (policy unverified)`,
    threshold,
    actualValue: typeof value === "number" && !Number.isFinite(value) ? null : value,
    status,
  };
}

function stopLoss(f: IssuerFinancials): ComplianceTestRecord {
  const threshold = "Monitor at a 5% decline from acquisition";
  if (f.phase === "pre_bid") return check(STOP_LOSS, "7", threshold, PRE_BID, "conditional");
  const { acquisitionPriceRs: cost, currentPriceRs: price } = f;
  if (!valid(cost) || cost === 0 || !valid(price))
    return check(STOP_LOSS, "7", threshold, null, "manual_review");
  // Compare integer paise to keep 5% boundaries stable.
  const costPaise = Math.round(cost * 100);
  const pricePaise = Math.round(price * 100);
  if (costPaise / 100 !== cost || pricePaise / 100 !== price ||
      !Number.isSafeInteger(costPaise * 95) || !Number.isSafeInteger(pricePaise * 100))
    return check(STOP_LOSS, "7", threshold, null, "manual_review");
  const difference = pricePaise * 100 - costPaise * 95;
  // The brief does not specify whether the trigger is inclusive. Escalate equality.
  const status = difference < 0 ? "fail" : difference === 0 ? "manual_review" : "pass";
  return check(STOP_LOSS, "7", threshold, `₹${cost} acquisition, ₹${price} current`, status);
}

function utilisationCheck(rule: string, limit: number, used: number): ComplianceTestRecord {
  const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 9 });
  const threshold = valid(limit) ? `≤ ₹${fmt(limit)} crore` : "Limit unavailable";
  if (!valid(limit) || !valid(used)) return check(rule, "limits", threshold, null, "manual_review");
  return check(rule, "limits", threshold,
    `₹${fmt(used)} crore utilised (headroom ₹${fmt(limit - used)} crore)`,
    used > limit ? "fail" : used === limit ? "conditional" : "pass");
}

export function runMandatoryPolicyChecks(f: IssuerFinancials, limits: ExposureLimits): ComplianceTestRecord[] {
  const profit = f.profitableLastThreeYears;
  return [
    check("Minimum credit rating BBB− stable", "1", "BBB− or better with stable outlook",
      f.creditRating ? `${f.creditRating} · ${f.creditOutlook || "outlook unconfirmed"}` : null, ratingStatus(f)),
    check("Post-issue market cap ≥ ₹2,000 crore", "2", "≥ ₹2,000 crore", f.postIssueMarketCapCr,
      screen(f.postIssueMarketCapCr, n => n >= 2000)),
    check("Profitable in each of the preceding three years", "3", "Profitable, FY-1 to FY-3",
      typeof profit === "boolean" ? String(profit) : null,
      typeof profit !== "boolean" ? "manual_review" : profit ? "pass" : "fail"),
    check("Post-issue free float ≥ 10%", "4", "≥ 10%", f.postIssueFreeFloatPct,
      screen(f.postIssueFreeFloatPct, n => n >= 10, 100)),
    check("Bank holding in issuer < 1%", "5", "< 1%", f.bankHoldingPct,
      screen(f.bankHoldingPct, n => n < 1, 100)),
    check("Industry/group allotment concentration ≤ ₹50 crore", "6", "≤ ₹50 crore", f.industryGroupAllotmentCr,
      screen(f.industryGroupAllotmentCr, n => n <= 50)),
    stopLoss(f),
    utilisationCheck("Issuer exposure limit", limits.issuerLimitCr, limits.issuerUtilisedCr),
    utilisationCheck("Annual investment limit", limits.annualLimitCr, limits.annualUtilisedCr),
    utilisationCheck("Aggregate exposure limit", limits.exposureLimitCr, limits.exposureUtilisedCr),
  ];
}

export function canGenerateFinalNote(
  complianceRecords: ComplianceTestRecord[],
  unresolvedExceptionCount: number,
  context?: { chainBrokenAt: number | null; simulated: boolean }
): { canGenerate: boolean; reason: string } {
  const block = (reason: string) => ({ canGenerate: false, reason });
  if (context?.chainBrokenAt != null) return block(`Audit log tampered at entry ${context.chainBrokenAt}.`);
  if (!Number.isSafeInteger(unresolvedExceptionCount) || unresolvedExceptionCount < 0)
    return block("Exception count unavailable.");
  if (unresolvedExceptionCount > 0)
    return block(`${unresolvedExceptionCount} exception(s) unresolved — review each with a recorded rationale.`);
  if (complianceRecords.length !== 10 || new Set(complianceRecords.map(r => r.rule)).size !== 10)
    return block("Incomplete or duplicate policy checks.");
  const failures = complianceRecords.filter(r => r.status === "fail");
  if (failures.length) return block(`Policy breach: ${failures.map(r => r.rule).join(", ")}.`);
  const pending = complianceRecords.filter(r => r.status !== "pass" &&
    !(r.status === "conditional" && r.rule === STOP_LOSS && r.actualValue === PRE_BID));
  if (pending.length)
    return block(`${pending.length} policy check(s) require manual review: ${pending.map(r => r.rule).join(", ")}.`);
  if (context?.chainBrokenAt !== null) return block("Audit verification required.");
  if (context.simulated !== true)
    return block("Draft only. Verify the effective Investment Policy and clause references before clearance.");
  return { canGenerate: true, reason: "Simulated review only. No unresolved pre-bid checks." };
}
