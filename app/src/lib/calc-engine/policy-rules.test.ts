import { describe, it, expect } from "vitest";
import { normaliseOutlook, runMandatoryPolicyChecks, canGenerateFinalNote, type IssuerFinancials, type ExposureLimits } from "./policy-rules";

const passingIssuer: IssuerFinancials = {
  creditRating: "BBB-", creditOutlook: "stable",
  postIssueMarketCapCr: 2850, // Tonbo-scale, illustrative
  profitableLastThreeYears: true,
  postIssueFreeFloatPct: 12,
  bankHoldingPct: 0,
  industryGroupAllotmentCr: 40,
  acquisitionPriceRs: 700,
  currentPriceRs: 700,
};

const passingLimits: ExposureLimits = {
  issuerLimitCr: 100,
  issuerUtilisedCr: 20,
  annualLimitCr: 1000,
  annualUtilisedCr: 400,
  exposureLimitCr: 5000,
  exposureUtilisedCr: 2000,
};

describe("runMandatoryPolicyChecks", () => {
  it("passes every check when all inputs clear the thresholds", () => {
    const results = runMandatoryPolicyChecks(passingIssuer, passingLimits);
    expect(results).toHaveLength(10); // 7 mandatory + issuer/annual/exposure limits
    expect(results.every((r) => r.status === "pass")).toBe(true);
  });

  it("fails market cap when below ₹2,000 crore", () => {
    const results = runMandatoryPolicyChecks({ ...passingIssuer, postIssueMarketCapCr: 1500 }, passingLimits);
    const check = results.find((r) => r.rule.startsWith("Post-issue market cap"));
    expect(check?.status).toBe("fail");
  });

  it("never silently passes on a missing rating — returns manual_review", () => {
    const results = runMandatoryPolicyChecks({ ...passingIssuer, creditRating: null }, passingLimits);
    const check = results.find((r) => r.rule.startsWith("Minimum credit rating"));
    expect(check?.status).toBe("manual_review");
  });

  it("flags the 5% stop-loss as a fail once the drop exceeds 5%", () => {
    const results = runMandatoryPolicyChecks({ ...passingIssuer, currentPriceRs: 650 }, passingLimits); // ~7.1% drop
    const check = results.find((r) => r.rule.includes("stop-loss"));
    expect(check?.status).toBe("fail");
  });

  it("fails a utilisation check once headroom goes negative", () => {
    const results = runMandatoryPolicyChecks(passingIssuer, { ...passingLimits, issuerUtilisedCr: 150 });
    const check = results.find((r) => r.rule === "Issuer exposure limit");
    expect(check?.status).toBe("fail");
  });
});

describe("canGenerateFinalNote", () => {
  it("blocks generation while exceptions are unresolved", () => {
    const results = runMandatoryPolicyChecks(passingIssuer, passingLimits);
    const gate = canGenerateFinalNote(results, 3);
    expect(gate.canGenerate).toBe(false);
    expect(gate.reason).toContain("3 exception(s) unresolved");
  });

  it("blocks generation while any policy check needs manual review", () => {
    const results = runMandatoryPolicyChecks({ ...passingIssuer, creditRating: null }, passingLimits);
    const gate = canGenerateFinalNote(results, 0, { chainBrokenAt: null, simulated: true });
    expect(gate.canGenerate).toBe(false);
    expect(gate.reason).toContain("manual review");
  });

  it("opens the gate once every exception is resolved and every check is determinate", () => {
    const results = runMandatoryPolicyChecks(passingIssuer, passingLimits);
    const gate = canGenerateFinalNote(results, 0, { chainBrokenAt: null, simulated: true });
    expect(gate.canGenerate).toBe(true);
  });
});

describe("UC2 screening safeguards", () => {
  const demo = { chainBrokenAt: null, simulated: true };
  const run = (patch: Partial<IssuerFinancials> = {}, limits: Partial<ExposureLimits> = {}) =>
    runMandatoryPolicyChecks({ ...passingIssuer, ...patch }, { ...passingLimits, ...limits });

  it("requires an explicit unambiguous stable outlook", () => {
    expect(normaliseOutlook("CARE A-; Stable")).toBe("stable");
    expect(normaliseOutlook("BBB-; watch, previously Stable")).toBeNull();
    expect(normaliseOutlook("AAA; Negative (previously Stable)")).toBeNull();
    expect(run({ creditOutlook: null })[0]?.status).toBe("manual_review");
    expect(run({ creditOutlook: "positive" })[0]?.status).toBe("manual_review");
    expect(run({ creditRating: "BB+" })[0]?.status).toBe("fail");
  });

  it("blocks every failed check including strict ownership and unrounded market cap", () => {
    for (const patch of [
      { bankHoldingPct: 1 }, { postIssueMarketCapCr: 1999.99999 }, { postIssueFreeFloatPct: 9.999999 },
      { industryGroupAllotmentCr: 50.01 }, { profitableLastThreeYears: false },
    ]) {
      const gate = canGenerateFinalNote(run(patch), 0, demo);
      expect(gate.canGenerate).toBe(false);
      expect(gate.reason).toContain("breach");
    }
  });

  it("defers the stop-loss only at the pre-bid stage", () => {
    const rows = run({ phase: "pre_bid", acquisitionPriceRs: null, currentPriceRs: null });
    expect(rows[6]?.status).toBe("conditional");
    expect(canGenerateFinalNote(rows, 0, demo).canGenerate).toBe(true);
    expect(run({ phase: "post_acquisition", currentPriceRs: null })[6]?.status).toBe("manual_review");
    expect(run({ acquisitionPriceRs: 0 })[6]?.status).toBe("manual_review");
    expect(run({ currentPriceRs: 665 })[6]?.status).toBe("manual_review");
    expect(run({ currentPriceRs: 664.99 })[6]?.status).toBe("fail");
    expect(run({ currentPriceRs: 665.01 })[6]?.status).toBe("pass");
  });

  it("rejects invalid figures, incomplete checks and exhausted limits", () => {
    expect(run({ bankHoldingPct: -1 })[4]?.status).toBe("manual_review");
    expect(run({ postIssueFreeFloatPct: 101 })[3]?.status).toBe("manual_review");
    expect(run({}, { annualUtilisedCr: NaN })[8]?.status).toBe("manual_review");
    expect(canGenerateFinalNote(run({}, { issuerUtilisedCr: 100 }), 0, demo).canGenerate).toBe(false);
    expect(canGenerateFinalNote(run().slice(1), 0, demo).canGenerate).toBe(false);
    expect(canGenerateFinalNote([], 0, demo).canGenerate).toBe(false);
  });

  it("never clears a real case from brief-only rules or a broken audit chain", () => {
    expect(run().every(r => r.policyClause.includes("policy unverified"))).toBe(true);
    expect(canGenerateFinalNote(run(), 0).canGenerate).toBe(false);
    expect(canGenerateFinalNote(run(), 0, { ...demo, simulated: false }).canGenerate).toBe(false);
    expect(canGenerateFinalNote(run(), 0, { ...demo, chainBrokenAt: 1 }).reason).toContain("tampered");
  });
});
