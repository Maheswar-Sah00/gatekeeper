// Run with: npx tsx scripts/generate-sample-ic-note.ts
import { Packer } from "docx";
import fs from "node:fs";
import path from "node:path";
import { buildIcNoteDocument } from "../src/lib/templates/ic-note";
import { runMandatoryPolicyChecks } from "../src/lib/calc-engine/policy-rules";
import { revenueGrowthPct } from "../src/lib/calc-engine/financial-metrics";

async function main() {
  const complianceTests = runMandatoryPolicyChecks(
    {
      creditRating: null,
      postIssueMarketCapCr: 2850,
      profitableLastThreeYears: null,
      postIssueFreeFloatPct: null,
      bankHoldingPct: 0,
      industryGroupAllotmentCr: null,
      acquisitionPriceRs: null,
      currentPriceRs: null,
    },
    { issuerLimitCr: 100, issuerUtilisedCr: 0, annualLimitCr: 1000, annualUtilisedCr: 0, exposureLimitCr: 5000, exposureUtilisedCr: 0 }
  );

  const doc = buildIcNoteDocument({
    issuerName: "Tonbo Imaging India Limited",
    referenceCase: "Tonbo Imaging India Limited — SAMPLE OUTPUT, placeholder data pending real RHP extraction",
    generatedAt: new Date().toISOString(),
    reviewerName: null, // gate closed: several policy checks are manual_review (rating/profitability/free-float not yet extracted)
    executiveSummary:
      "PLACEHOLDER — real executive summary requires the full RHP to be parsed. This sample demonstrates the document's structure and the labeling (EXTRACTED / CALCULATED / AI NARRATIVE) required by the brief, not a real recommendation.",
    extractedFields: [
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
    ],
    calculatedMetrics: [revenueGrowthPct(469.37, 412.1, "FY25 vs FY24 — illustrative, matches publicly reported FY25 revenue")],
    complianceTests,
    strengths: [
      { text: "PLACEHOLDER — real strengths require the full RHP's business-description section.", sourceCitation: "NOT YET SOURCED" },
    ],
    risks: [
      { text: "PLACEHOLDER — real risk factors require the full RHP's risk-factors section, re-ranked by materiality.", sourceCitation: "NOT YET SOURCED", potentialImpactCr: null },
    ],
    recommendation: null, // gate stays closed in this sample — several fields are unavailable
  });

  const buffer = await Packer.toBuffer(doc);
  const outDir = path.resolve(__dirname, "../../data/processed");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "sample-ic-note.docx");
  fs.writeFileSync(outPath, buffer);
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
