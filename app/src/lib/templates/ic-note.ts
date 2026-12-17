// Generates the draft IC Note (Word) — Task 5 of the brief.
// Required minimum contents (brief §5): executive summary, company and industry profile,
// issue details, financial analysis, strengths, risks, valuation, anchor assessment,
// compliance status and recommendation fields.
//
// Every material fact is labeled extracted / calculated / narrative (brief: "Clearly
// label extracted facts, system calculations and AI-generated narrative") and cites a
// source. The recommendation section explicitly cannot render if the compliance gate
// is closed — see canGenerateFinalNote in calc-engine/policy-rules.ts; this module only
// ever gets called after that gate has already opened.

import {
  Document,
  Paragraph,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  ShadingType,
} from "docx";
import type { ExtractedFieldRecord, CalculatedMetricRecord, ComplianceTestRecord } from "../calc-engine/types";

export interface IcNoteInput {
  profile?:string;
  comparisons?:string[];
  market?: string[];
  scenario?: string;
  issuerName: string;
  referenceCase: string;
  generatedAt: string;
  reviewerName: string | null; // null until a human has actually approved this note
  trends?:string[];
  actions?:string[];
  executiveSummary: string; // AI-generated narrative — must be labeled as such in the doc
  extractedFields: ExtractedFieldRecord[];
  calculatedMetrics: CalculatedMetricRecord[];
  complianceTests: ComplianceTestRecord[];
  strengths: { text: string; sourceCitation: string }[];
  risks: { text: string; sourceCitation: string; potentialImpactCr: number | null }[];
  recommendation: string | null; // null while the compliance gate is closed
}

function labeledParagraph(label: "AWAITING REVIEW" | "HUMAN REVIEW" | "EXTRACTED" | "CALCULATED" | "SYSTEM SUMMARY", text: string, citation?: string) {
  const color = label === "EXTRACTED" ? "1D4ED8" : label === "CALCULATED" ? "047857" : "B45309";
  return new Paragraph({
    children: [
      new TextRun({ text: `[${label}] `, bold: true, color }),
      new TextRun({ text }),
      ...(citation ? [new TextRun({ text: ` (Source: ${citation})`, italics: true, size: 18 })] : []),
    ],
  });
}

function complianceStatusShading(status: ComplianceTestRecord["status"]): string {
  switch (status) {
    case "pass":
      return "D1FAE5";
    case "fail":
      return "FEE2E2";
    case "conditional":
    case "manual_review":
      return "FEF3C7";
  }
}

export function buildIcNoteDocument(input: IcNoteInput): Document {
  const children: (Paragraph | Table)[] = [];

  children.push(
    new Paragraph({ text: input.reviewerName ? "Investment Committee Note — SIMULATED REVIEW" : "Investment Committee Note — DRAFT", heading: HeadingLevel.TITLE }),
    new Paragraph({ text: `${input.issuerName} — ${input.referenceCase}` }),
    new Paragraph({ text: `Generated: ${input.generatedAt}` }),
    new Paragraph({
      text: input.reviewerName
        ? `Reviewed and approved by: ${input.reviewerName}`
        : "⚠ NOT YET REVIEWER-APPROVED — this draft is not an authorised recommendation.",
    })
  );

  children.push(new Paragraph({ text: "1. Executive Summary", heading: HeadingLevel.HEADING_1 }));
  children.push(labeledParagraph("SYSTEM SUMMARY", input.executiveSummary));

  children.push(new Paragraph({ text: "2. Issuer and Issue Details", heading: HeadingLevel.HEADING_1 }));
  if(input.profile)children.push(new Paragraph(input.profile));
  for (const f of input.extractedFields) {
    children.push(
      labeledParagraph(
        f.validationStatus==="flagged"?"AWAITING REVIEW":f.pageOrSection.includes("reviewer:") ? "HUMAN REVIEW" : "EXTRACTED",
        `${f.fieldName}: ${f.value ?? "unavailable"}${f.unit ? ` ${f.unit}` : ""}`,
        `${f.sourceFile}, ${f.pageOrSection}`
      )
    );
  }

  children.push(new Paragraph({ text: "3. Financial Analysis", heading: HeadingLevel.HEADING_1 }));
  for(const line of input.trends??[])children.push(labeledParagraph("CALCULATED",line));
  for (const m of input.calculatedMetrics) {
    const value = m.result == null ? `not computable (${m.exceptionStatus})` : `${m.result.toFixed(2)}${m.unit ?? ""}`;
    children.push(labeledParagraph("CALCULATED", `${m.metric}: ${value}`, m.formula));
  }

  if(input.comparisons?.length){
    children.push(new Paragraph({text:"Reconciliation with reported ratios · ₹ million",heading:HeadingLevel.HEADING_2}));
    for(const line of input.comparisons)children.push(new Paragraph(line));
  }
  if (input.scenario) {
    children.push(new Paragraph({text:"Bid scenarios · illustrative",heading:HeadingLevel.HEADING_2}));
    children.push(labeledParagraph("CALCULATED",input.scenario));
  }
  children.push(new Paragraph({text:"Valuation and anchor assessment",heading:HeadingLevel.HEADING_2}));
  for (const line of input.market ?? ["Awaiting market evidence."]) children.push(new Paragraph(line));

  children.push(new Paragraph({ text: "4. Strengths", heading: HeadingLevel.HEADING_1 }));
  if (!input.strengths.length) children.push(new Paragraph("Analyst assessment pending."));
  for (const s of input.strengths) {
    children.push(labeledParagraph("SYSTEM SUMMARY", s.text, s.sourceCitation));
  }

  children.push(new Paragraph({ text: "5. Risks", heading: HeadingLevel.HEADING_1 }));
  for (const r of input.risks) {
    children.push(
      labeledParagraph(
        "SYSTEM SUMMARY",
        `${r.text}${r.potentialImpactCr != null ? ` (potential impact: ₹${r.potentialImpactCr} cr)` : ""}`,
        r.sourceCitation
      )
    );
  }

  children.push(new Paragraph({ text: "6. Investment Policy Compliance", heading: HeadingLevel.HEADING_1 }));
  const policyTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: ["Rule", "Clause", "Threshold", "Actual", "Status"].map(
          (h) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })] })
        ),
      }),
      ...input.complianceTests.map(
        (c) =>
          new TableRow({
            children: [c.rule, c.policyClause, c.threshold, String(c.actualValue ?? "—"), c.status].map(
              (val, i) =>
                new TableCell({
                  shading: i === 4 ? { type: ShadingType.CLEAR, fill: complianceStatusShading(c.status) } : undefined,
                  children: [new Paragraph({ text: String(val) })],
                })
            ),
          })
      ),
    ],
  });
  children.push(policyTable);

  children.push(new Paragraph({ text: "7. Recommendation", heading: HeadingLevel.HEADING_1 }));
  if(input.actions?.length){
    children.push(new Paragraph({text:"Priority items for committee review",heading:HeadingLevel.HEADING_2}));
    for(const line of input.actions.slice(0,5))children.push(labeledParagraph("AWAITING REVIEW",line));
    if(input.actions.length>5)children.push(new Paragraph("See the exceptions file for the remaining "+(input.actions.length-5)+" items."));
  }
  if (input.recommendation == null) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "No recommendation is rendered: the compliance gate is still closed (unresolved exceptions or a policy check awaiting manual review). A human reviewer must resolve every open item before this section can generate.",
            bold: true,
            color: "B91C1C",
          }),
        ],
      })
    );
  } else {
    children.push(labeledParagraph("HUMAN REVIEW", input.recommendation));
  }

  return new Document({
    sections: [{ children }],
  });
}
