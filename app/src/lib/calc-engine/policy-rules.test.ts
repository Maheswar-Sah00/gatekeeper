import { describe, it, expect } from "vitest";
import { runMandatoryPolicyChecks, canGenerateFinalNote, type IssuerFinancials, type ExposureLimits } from "./policy-rules";

const passingIssuer: IssuerFinancials = {
  creditRating: "BBB-",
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
    const gate = canGenerateFinalNote(results, 0);
    expect(gate.canGenerate).toBe(false);
    expect(gate.reason).toContain("manual review");
  });

  it("opens the gate once every exception is resolved and every check is determinate", () => {
    const results = runMandatoryPolicyChecks(passingIssuer, passingLimits);
    const gate = canGenerateFinalNote(results, 0);
    expect(gate.canGenerate).toBe(true);
  });
});
