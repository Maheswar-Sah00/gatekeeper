import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildIpoWorkingWorkbook } from "./ipo-working";
import { runMandatoryPolicyChecks } from "../calc-engine/policy-rules";
import { revenueGrowthPct, ebitdaMarginPct, peRatio, evToEbitda } from "../calc-engine/financial-metrics";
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
    expect(financialSheet.getCell("B2").formula).toContain("(H2-I2)/I2*100");
    expect(financialSheet.getCell("B2").result).toBeCloseTo((469.37 - 412.1) / 412.1 * 100);
    expect(financialSheet.getCell("B3").value).toBe("Review");
    expect(financialSheet.getCell("G3").value).toBe("division_by_zero");

    // Verify it actually serializes to a real, non-trivial xlsx buffer.
    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });

  it("retains linked cells, unrounded cached values and denominator guards after XLSX serialization", async () => {
    const terms = {
      price_band_high: 100, pre_issue_shares: "9,000,000", fresh_issue_shares: 1_000_000,
      ofs_shares: 2_000_000, pat_fy_latest_mn: 125, total_borrowings_mn: 40, ebitda_fy_latest_mn: 300,
    };
    const wb = await buildIpoWorkingWorkbook({
      issuerName: "Synthetic", referenceCase: "Mixed issue", generatedAt: new Date().toISOString(),
      fieldKeys: Object.keys(terms),
      extractedFields: Object.entries(terms).map(([fieldName, value]) => ({
        fieldName, value, period: "FY26", unit: null, confidence: 1, sourceFile: "fixture",
        pageOrSection: "1", validationStatus: "verified",
      })),
      calculatedMetrics: [
        { metric: "Issue size at cap price", result: 30, formula: "fixture", period: "IPO", unit: "₹ crore",
          inputs: { priceCap: 100, freshShares: 1_000_000, ofsShares: 2_000_000 }, exceptionStatus: "ok" },
        { metric: "Post-issue market cap at cap price", result: 100, formula: "fixture", period: "IPO", unit: "₹ crore",
          inputs: { shares: 10_000_000, priceCap: 100 }, exceptionStatus: "ok" },
        peRatio(100, 12.5, "FY26"),
        evToEbitda(104, 30, "FY26"),
      ],
      complianceTests: [], exceptions: [],
    });
    expect(wb.calcProperties.fullCalcOnLoad).toBe(true);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await wb.xlsx.writeBuffer());
    const sheet = reopened.getWorksheet("Financial Analysis")!;
    expect(sheet.getCell("B2").formula).toContain("(H2+I2)*J2/10000000");
    expect(sheet.getCell("J2").formula).toContain("'Extracted Data'!$B$2");
    expect(sheet.getCell("I3").formula).toContain("'Extracted Data'!$B$2");
    expect(sheet.getCell("H3").formula).toContain("'Extracted Data'!$B$3+'Extracted Data'!$B$4");
    expect(sheet.getCell("H4").formula).toContain("$B$3");
    expect(sheet.getCell("I4").formula).toContain("'Extracted Data'!$B$6/10");
    expect(sheet.getCell("H5").formula).toContain("$B$3+'Extracted Data'!$B$7/10");
    expect(sheet.getCell("B5").result).toBeCloseTo(104 / 30, 12);
    expect(sheet.getCell("B5").formula).toContain("I5>0");
    expect(sheet.getCell("G5").formula).toContain("ISNUMBER(B5)");
  });
});
