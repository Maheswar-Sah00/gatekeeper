// Generates a sample IPO Working workbook with placeholder/illustrative data, so the
// output format can be inspected before real RHP extraction is wired in.
// Run with: npx tsx scripts/generate-sample-ipo-working.ts

import { buildIpoWorkingWorkbook } from "../src/lib/templates/ipo-working";
import { runMandatoryPolicyChecks } from "../src/lib/calc-engine/policy-rules";
import { revenueGrowthPct, ebitdaMarginPct, debtToEquity, peRatio } from "../src/lib/calc-engine/financial-metrics";
import type { ExtractedFieldRecord, Exception } from "../src/lib/calc-engine/types";
import fs from "node:fs";
import path from "node:path";

async function main() {
  const extractedFields: ExtractedFieldRecord[] = [
    {
      fieldName: "Issuer name",
      value: "Tonbo Imaging India Limited",
      unit: null,
      period: "IPO",
      sourceFile: "Tonbo_RHP.pdf (public, Chittorgarh)",
      pageOrSection: "Cover page",
      confidence: 0.99,
      validationStatus: "verified",
    },
    {
      fieldName: "Issue size (pure OFS)",
      value: 852.18,
      unit: "₹ crore",
      period: "IPO",
      sourceFile: "Tonbo_RHP.pdf (public, Chittorgarh)",
      pageOrSection: "Cover page",
      confidence: 0.98,
      validationStatus: "verified",
    },
    {
      fieldName: "Price band",
      value: "665–700",
      unit: "₹/share",
      period: "IPO",
      sourceFile: "Tonbo_RHP.pdf (public, Chittorgarh)",
      pageOrSection: "p.3",
      confidence: 0.99,
      validationStatus: "verified",
    },
    {
      fieldName: "Anchor round size",
      value: 255.36,
      unit: "₹ crore",
      period: "IPO",
      sourceFile: "Inc42 anchor coverage (public)",
      pageOrSection: "n/a — news report, not RHP",
      confidence: 0.85,
      validationStatus: "flagged", // flagged: secondary source, not the RHP itself
    },
    {
      fieldName: "FY25 revenue",
      value: "PLACEHOLDER — not yet extracted from real RHP",
      unit: "₹ crore",
      period: "FY25",
      sourceFile: "NOT YET SOURCED",
      pageOrSection: "NOT YET SOURCED",
      confidence: 0,
      validationStatus: "unavailable",
    },
  ];

  const calculatedMetrics = [
    revenueGrowthPct(469.37, 412.1, "FY25 vs FY24 — illustrative, matches publicly reported FY25 revenue figure"),
    ebitdaMarginPct(0, 0, "FY25 — inputs not yet extracted, demonstrates division-by-zero guard"),
    debtToEquity(0, 0, "FY25 — inputs not yet extracted, demonstrates negative/zero-denominator guard"),
    peRatio(2850, -5, "FY25 — illustrative negative-earnings case, demonstrates non-comparable-period guard"),
  ];

  const complianceTests = runMandatoryPolicyChecks(
    {
      creditRating: null, // not yet extracted — should show manual_review, not a guess
      postIssueMarketCapCr: 2850, // illustrative, within public price-band range
      profitableLastThreeYears: null,
      postIssueFreeFloatPct: null,
      bankHoldingPct: 0,
      industryGroupAllotmentCr: null,
      acquisitionPriceRs: null,
      currentPriceRs: null,
    },
    {
      issuerLimitCr: 100,
      issuerUtilisedCr: 0, // placeholder — AU Bank's real utilisation not available pre-shortlisting
      annualLimitCr: 1000,
      annualUtilisedCr: 0,
      exposureLimitCr: 5000,
      exposureUtilisedCr: 0,
    }
  );

  const exceptions: Exception[] = [
    {
      id: "EXC-001",
      kind: "missing_field",
      description: "FY25 revenue, rating, free float % and profitability history not yet extracted — real RHP parsing not wired in.",
      relatedField: "FY25 revenue",
      severity: "critical",
      resolved: false,
    },
    {
      id: "EXC-002",
      kind: "low_confidence",
      description: "Anchor round size sourced from a news report (Inc42), not the RHP/anchor filing itself — needs re-validation against the primary document per the source hierarchy.",
      relatedField: "Anchor round size",
      severity: "non_critical",
      resolved: false,
    },
  ];

  const wb = await buildIpoWorkingWorkbook({
    issuerName: "Tonbo Imaging India Limited",
    referenceCase: "Tonbo Imaging India Limited — SAMPLE OUTPUT, placeholder data pending real RHP extraction",
    generatedAt: new Date().toISOString(),
    extractedFields,
    calculatedMetrics,
    complianceTests,
    exceptions,
  });

  const outDir = path.resolve(__dirname, "../../data/processed");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "sample-ipo-working.xlsx");
  await wb.xlsx.writeFile(outPath);
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
