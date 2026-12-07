import { describe, it, expect } from "vitest";
import { buildIpoWorkingWorkbook } from "./ipo-working";
import { runMandatoryPolicyChecks } from "../calc-engine/policy-rules";
import { revenueGrowthPct, ebitdaMarginPct } from "../calc-engine/financial-metrics";
import type { ExtractedFieldRecord, Exception } from "../calc-engine/types";

// PLACEHOLDER DATA: illustrative only, matching the brief's publicly known Tonbo
// Imaging figures where available (see TRACK_DECISION.md). Not the real extracted
// output — that needs the actual RHP parsed, which isn't wired in yet.
describe("buildIpoWorkingWorkbook", () => {
  it("generates a workbook with Cover as the first sheet and all 5 sheets present", async () => {
    const extractedFields: ExtractedFieldRecord[] = [
      {
        fieldName: "Issue size (OFS)",
        value: "852.18",
        unit: "₹ crore",
        period: "IPO",
        sourceFile: "Tonbo_RHP.pdf",
        pageOrSection: "Cover page",
        confidence: 0.98,
        validationStatus: "verified",
      },
      {
        fieldName: "Price band (upper)",
        value: 700,
        unit: "₹/share",
        period: "IPO",
        sourceFile: "Tonbo_RHP.pdf",
        pageOrSection: "p.3",
        confidence: 0.99,
        validationStatus: "verified",
      },
    ];

    const calculatedMetrics = [
      revenueGrowthPct(469.37, 412.1, "FY25"),
      ebitdaMarginPct(50, 0, "FY25"), // deliberately triggers an exception row to verify highlighting
    ];

    const complianceTests = runMandatoryPolicyChecks(
      {
        creditRating: "BBB-",
        postIssueMarketCapCr: 2850,
        profitableLastThreeYears: true,
        postIssueFreeFloatPct: 12,
        bankHoldingPct: 0,
        industryGroupAllotmentCr: 40,
        acquisitionPriceRs: 700,
        currentPriceRs: 700,
      },
      { issuerLimitCr: 100, issuerUtilisedCr: 20, annualLimitCr: 1000, annualUtilisedCr: 400, exposureLimitCr: 5000, exposureUtilisedCr: 2000 }
    );

    const exceptions: Exception[] = [
      {
        id: "EXC-001",
        kind: "low_confidence",
        description: "EBITDA margin could not be computed — revenue input was zero.",
        relatedField: "EBITDA margin %",
        severity: "non_critical",
        resolved: false,
      },
    ];

    const wb = await buildIpoWorkingWorkbook({
      issuerName: "Tonbo Imaging India Limited",
      referenceCase: "Tonbo Imaging India Limited",
      generatedAt: new Date().toISOString(),
      extractedFields,
      calculatedMetrics,
      complianceTests,
      exceptions,
    });

    const sheetNames = wb.worksheets.map((s) => s.name);
    expect(sheetNames[0]).toBe("Cover");
    expect(sheetNames).toEqual(
      expect.arrayContaining(["Cover", "Extracted Data", "Financial Analysis", "Policy Tests", "Exception Report"])
    );
    expect(wb.worksheets).toHaveLength(5);

    const policySheet = wb.getWorksheet("Policy Tests")!;
    // 7 mandatory checks + 3 limit checks + 1 header row = 11 rows
    expect(policySheet.rowCount).toBe(11);

    const financialSheet = wb.getWorksheet("Financial Analysis")!;
    expect(financialSheet.rowCount).toBe(3); // header + 2 metrics

    // Verify it actually serializes to a real, non-trivial xlsx buffer.
    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});
