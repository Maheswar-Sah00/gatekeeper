import { describe, it, expect } from "vitest";
import { approve, derivePolicyInputs, gate, normaliseRating, resolveException, ReviewError, type CaseState } from "./case";
import { sampleCase } from "./sample-case";

const R = "A. Reviewer (DCM)";
const WHY = "Checked against RHP page; value confirmed in the restated summary.";

function resolveAll(s: CaseState, values: Record<string, string>): CaseState {
  for (const e of s.exceptions.filter((x) => !x.resolved)) {
    const key = e.id.replace("EXC-", "");
    s = resolveException(s, e.id, R, values[key] ?? "", WHY);
  }
  return s;
}

const fullValues: Record<string, string> = {
  price_band_high: "700",
  bid_open_date: "14-Oct-2026",
  bid_close_date: "16-Oct-2026",
  revenue_fy_latest_mn: "469.37",
  revenue_fy_prior_mn: "412.10",
  pat_fy_latest_mn: "50",
  pat_fy_prior_mn: "40",
  pat_fy_prior2_mn: "30",
  net_worth_mn: "500",
  pre_issue_shares: "50000000",
  promoter_holding_post_pct: "60",
  credit_rating: "CARE A-; Stable",
};

describe("review case", () => {
  it("starts with the gate closed and the misread price band flagged", () => {
    const s = sampleCase();
    const g = gate(s);
    expect(g.canGenerate).toBe(false);
    expect(s.exceptions.find((e) => e.id === "EXC-price_band_high")?.severity).toBe("critical");
    expect(g.chainBrokenAt).toBeNull();
  });

  it("normalises agency rating strings", () => {
    expect(normaliseRating("CARE A-; Stable")).toBe("A-");
    expect(normaliseRating("[ICRA]BBB+ (Positive)")).toBe("BBB+");
    expect(normaliseRating("Not rated")).toBeNull();
  });

  it("refuses resolutions without rationale, or a critical field without a value", () => {
    const s = sampleCase();
    expect(() => resolveException(s, "EXC-price_band_high", R, "700", "ok")).toThrow(ReviewError);
    expect(() => resolveException(s, "EXC-credit_rating", R, "", WHY)).toThrow(/critical field needs a value/);
  });

  it("derives market cap, free float and profitability from reviewer-confirmed fields", () => {
    const s = resolveAll(sampleCase(), fullValues);
    const p = derivePolicyInputs(s);
    expect(p.postIssueMarketCapCr).toBe(3500); // 700 × 5 cr shares / 1e7
    expect(p.postIssueFreeFloatPct).toBe(40);
    expect(p.profitableLastThreeYears).toBe(true);
    expect(p.creditRating).toBe("A-");
  });

  it("opens the gate only once every exception is resolved, logs each step, and allows approval", () => {
    let s = sampleCase();
    expect(() => approve(s, R, "Recommend participation in the anchor book at ₹40 crore.")).toThrow(/Gate closed/);
    s = resolveAll(s, fullValues);
    const g = gate(s);
    expect(g.openExceptions).toBe(0);
    expect(g.canGenerate).toBe(true);
    expect(() => approve(s, R, "Recommend participation in the anchor book at ₹40 crore.")).toThrow(/Maker–checker/);
    s = approve(s, "Head of DCM", "Recommend participation in the anchor book at ₹40 crore.");
    expect(s.approval?.reviewer).toBe("Head of DCM");
    expect(s.audit.at(-1)?.action).toBe("approved IC Note for generation");
    expect(gate(s).chainBrokenAt).toBeNull();
  });

  it("detects a tampered rationale in the audit log", () => {
    const s = resolveAll(sampleCase(), fullValues);
    s.audit[4] = { ...s.audit[4]!, reason: "whatever" };
    expect(gate(s).chainBrokenAt).toBe(5);
    expect(() => approve(s, "Head of DCM", "Recommend participation in the anchor book at ₹40 crore.")).toThrow(/tampered/);
  });
});
