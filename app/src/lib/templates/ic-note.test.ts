import { describe, it, expect } from "vitest";
import { Packer } from "docx";
import JSZip from "jszip";
import { buildIcNoteDocument } from "./ic-note";
import { runMandatoryPolicyChecks } from "../calc-engine/policy-rules";

/** .docx is a zip of XML parts — unzip document.xml to assert on the actual rendered text. */
async function extractDocumentText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("word/document.xml")!.async("string");
  return xml;
}

describe("buildIcNoteDocument", () => {
  const baseInput = {
    issuerName: "Tonbo Imaging India Limited",
    referenceCase: "Tonbo Imaging India Limited",
    generatedAt: new Date().toISOString(),
    extractedFields: [
      {
        fieldName: "Issue size (OFS)",
        value: 852.18,
        unit: "₹ crore",
        period: "IPO",
        sourceFile: "Tonbo_RHP.pdf",
        pageOrSection: "Cover page",
        confidence: 0.98,
        validationStatus: "verified" as const,
      },
    ],
    calculatedMetrics: [
      { metric: "Revenue growth %", result: 13.9, formula: "(cur-prior)/prior*100", inputs: { cur: 469.37, prior: 412.1 }, period: "FY25", unit: "%", exceptionStatus: "ok" as const },
    ],
    complianceTests: runMandatoryPolicyChecks(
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
    ),
    strengths: [{ text: "Sole supplier position in a niche defence-optics segment.", sourceCitation: "Tonbo_RHP.pdf, p.45" }],
    risks: [{ text: "High customer concentration in defence procurement.", sourceCitation: "Tonbo_RHP.pdf, p.52", potentialImpactCr: 120 }],
    executiveSummary: "Illustrative summary — not a real recommendation.",
  };

  it("withholds the recommendation section and shows the gate-closed warning while reviewerName/recommendation are null", async () => {
    const doc = buildIcNoteDocument({ ...baseInput, reviewerName: null, recommendation: null });
    const buffer = await Packer.toBuffer(doc);
    const xml = await extractDocumentText(buffer);
    expect(xml).toContain("NOT YET REVIEWER-APPROVED");
    expect(xml).toContain("gate is still closed");
    expect(xml).not.toContain("proceed subject to");
  });

  it("renders the actual recommendation text once a reviewer has approved and the gate is open", async () => {
    const recommendationText = "Illustrative: proceed subject to final confirmation of all extracted fields against the primary RHP.";
    const doc = buildIcNoteDocument({
      ...baseInput,
      reviewerName: "A. Reviewer (DCM)",
      recommendation: recommendationText,
    });
    const buffer = await Packer.toBuffer(doc);
    const xml = await extractDocumentText(buffer);
    expect(xml).toContain("Reviewed and approved by: A. Reviewer (DCM)");
    expect(xml).toContain("proceed subject to final confirmation");
    expect(xml).not.toContain("gate is still closed");
  });
});
