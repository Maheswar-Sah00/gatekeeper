// Generates the IPO Working (Excel) — Task 5 of the brief.
// Required minimum contents (brief §5): extracted data, formulas, financial analysis,
// valuation, anchor analysis, limits, policy tests, sources and exceptions.
//
// Rule followed throughout: every number the IC note relies on must trace to either
// an ExtractedFieldRecord (a cited fact) or a CalculatedMetricRecord (a formula) — never
// a bare number typed into a cell. Live Excel formulas are used wherever the brief's own
// numbers allow it, so a reviewer can audit the math inside Excel itself, not just trust
// our TypeScript.

import ExcelJS from "exceljs";
import type { ExtractedFieldRecord, CalculatedMetricRecord } from "../calc-engine/types";
import type { ComplianceTestRecord } from "../calc-engine/types";
import type { Exception } from "../calc-engine/types";

export interface IpoWorkingInput {
  issuerName: string;
  referenceCase: string; // e.g. "Tonbo Imaging India Limited"
  generatedAt: string; // ISO timestamp
  extractedFields: ExtractedFieldRecord[];
  /** Case field IDs in extractedFields order. No fuzzy matching on labels or numbers. */
  fieldKeys?: string[];
  calculatedMetrics: CalculatedMetricRecord[];
  complianceTests: ComplianceTestRecord[];
  exceptions: Exception[];
}

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF1F2937" },
};
const HEADER_FONT: Partial<ExcelJS.Font> = { color: { argb: "FFFFFFFF" }, bold: true };

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
  });
}

// Only these expressions become XLSX formulas. Do not execute model output,
// source text, or the human-readable formula string on a metric.
const calculations = new Map<string, [string[], string]>([
  ["Maximum offer size", [["fresh_amount_mn","ofs_amount_mn"],"(H@+I@)/10"]],
  ["Cap / reported diluted EPS",[["priceCap","diluted_eps"],"H@/I@"]],
  ["Issue size at cap price", [["ofsShares", "freshShares", "priceCap"], "(H@+I@)*J@/10000000"]],
  ["Post-issue market cap at cap price", [["shares", "priceCap"], "H@*I@/10000000"]],
  ["Revenue growth %", [["current_revenue", "prior_revenue"], "(H@-I@)/I@*100"]],
  ["EBITDA margin %", [["ebitda", "revenue"], "H@/I@*100"]],
  ["Net margin %", [["net_profit", "revenue"], "H@/I@*100"]],
  ["Debt-to-equity (x)", [["total_debt", "total_equity"], "H@/I@"]],
  ["Return on equity %", [["net_profit", "average_equity"], "H@/I@*100"]],
  ["P/E ratio (x)", [["market_cap_cr", "net_profit_cr"], "H@/I@"]],
  ["EV / EBITDA (x)", [["enterprise_value_cr", "ebitda_cr"], "H@/I@"]],
  ["Largest anchor investor concentration %", [["largest_anchor_allotment_cr", "total_anchor_book_cr"], "H@/I@*100"]],
  ["Post-issue free float %", [["public_shareholding_post_issue", "total_shares_post_issue"], "H@/I@*100"]],
]);

const factMap = new Map<string, string>([
  ["ofsShares", "ofs_shares"], ["freshShares", "fresh_issue_shares"], ["priceCap", "price_band_high"],
  ["current_revenue", "revenue_fy_latest_mn"], ["revenue", "revenue_fy_latest_mn"],
  ["prior_revenue", "revenue_fy_prior_mn"], ["ebitda", "ebitda_fy_latest_mn"],
  ["net_profit", "pat_fy_latest_mn"], ["total_debt", "total_borrowings_mn"],
  ["closing_equity","net_worth_mn"], ["total_equity", "net_worth_mn"], ["total_shares_post_issue", "post_issue_shares"],
  ["public_shareholding_post_issue", "public_shareholding_post_issue"],
  ["largest_anchor_allotment_cr", "largest_anchor_allotment_cr"], ["total_anchor_book_cr", "total_anchor_book_cr"],
]);

type Source = { ref: string; value: number };
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));

// The denomination of the financials in the case schema is ₹ million.
// Keep derived market cap unrounded when it flows into a multiple.
function operandLink(key: string, metric: CalculatedMetricRecord, facts: Map<string, Source>, market?: Source) {
  const expected = metric.inputs[key]!;
  const link = (src?: Source, divisor = 1) => src && near(src.value / divisor, expected)
    ? `IF(ISNUMBER(${src.ref}),${src.ref}${divisor === 1 ? "" : "/" + divisor},"")` : undefined;
  if (key === "shares") {
    const post = facts.get("post_issue_shares");
    if (post) return link(post);
    const pre = facts.get("pre_issue_shares"), fresh = facts.get("fresh_issue_shares");
    if (pre && fresh && pre.value + fresh.value === expected)
      return `IF(COUNT(${pre.ref},${fresh.ref})=2,${pre.ref}+${fresh.ref},"")`;
    if (!fresh) return link(pre);
    return undefined;
  }
  if (key === "average_equity" && metric.period?.includes("closing equity")) return link(facts.get("net_worth_mn"));
  if (key === "market_cap_cr") return link(market);
  if (key === "net_profit_cr") return link(facts.get("pat_fy_latest_mn"), 10);
  if (key === "ebitda_cr") return link(facts.get("ebitda_fy_latest_mn"), 10);
  if (key === "enterprise_value_cr" && market) {
    const debt = facts.get("total_borrowings_mn");
    if (debt && near(market.value + debt.value / 10, expected))
      return `IF(COUNT(${market.ref},${debt.ref})=2,${market.ref}+${debt.ref}/10,"")`;
  }
  return link(facts.get(factMap.get(key) ?? key));
}

export async function buildIpoWorkingWorkbook(input: IpoWorkingInput): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aureka IC Copilot";
  wb.created = new Date(input.generatedAt);
  wb.calcProperties.fullCalcOnLoad = true;

  // --- Cover sheet (created first so it's the first tab — ExcelJS orders sheets by
  // creation order; sorting the `.worksheets` getter afterward is a no-op since it's
  // computed from internal state, not a reorderable array). ---
  const cover = wb.addWorksheet("Cover", { properties: { tabColor: { argb: "FF1F2937" } } });
  cover.getCell("A1").value = "IPO Working";
  cover.getCell("A1").font = { size: 18, bold: true };
  cover.getCell("A2").value = `Issuer: ${input.issuerName}`;
  cover.getCell("A3").value = `Reference case: ${input.referenceCase}`;
  cover.getCell("A4").value = `Generated: ${input.generatedAt}`;
  cover.getCell("A6").value =
    "Financial Analysis recalculates from columns H–J. Green operands link to source cells or derived metrics. Blue operands are separate inputs supplied by the calculation engine. Check their evidence before use.";
  cover.getRow(6).height = 54;
  cover.getCell("A7").value = "Policy tests and exceptions are export-time snapshots. Workbook edits are scenarios only. Save changes in Gatekeeper for a fresh review and approval.";
  cover.getCell("A7").alignment = { wrapText: true };
  cover.getRow(7).height = 42;
  cover.getCell("A6").alignment = { wrapText: true };
  cover.getColumn("A").width = 100;

  // --- Sheet 2: Extracted Data (cited facts, never fabricated) ---
  const extractedSheet = wb.addWorksheet("Extracted Data");
  extractedSheet.columns = [
    { header: "Field", key: "fieldName", width: 32 },
    { header: "Value", key: "value", width: 20 },
    { header: "Unit", key: "unit", width: 10 },
    { header: "Period", key: "period", width: 12 },
    { header: "Source File", key: "sourceFile", width: 24 },
    { header: "Page/Section", key: "pageOrSection", width: 16 },
    { header: "Confidence", key: "confidence", width: 12 },
    { header: "Validation Status", key: "validationStatus", width: 16 },
  ];
  styleHeaderRow(extractedSheet.getRow(1));
  const facts = new Map<string, Source>();
  for (const [index, f] of input.extractedFields.entries()) {
    const key = input.fieldKeys?.[index];
    const value = key && typeof f.value === "string" && /^[-+]?\d[\d,]*(\.\d+)?$/.test(f.value.trim())
      && (Array.from(factMap.values()).includes(key) || ["pre_issue_shares", "post_issue_shares"].includes(key))
      ? Number(f.value.replaceAll(",", "")) : f.value;
    const row = extractedSheet.addRow({
      fieldName: f.fieldName,
      value,
      unit: f.unit ?? "",
      period: f.period ?? "",
      sourceFile: f.sourceFile,
      pageOrSection: f.pageOrSection,
      confidence: f.confidence,
      validationStatus: f.validationStatus,
    });
    if (key && f.validationStatus==="verified" && typeof value === "number" && Number.isFinite(value)) {
      facts.set(key, { ref: `'Extracted Data'!$B$${row.number}`, value });
    }
  }
  extractedSheet.getColumn("confidence").numFmt = "0%";

  // --- Sheet 3: Financial Analysis (live formulas, not just results) ---
  const calcSheet = wb.addWorksheet("Financial Analysis");
  calcSheet.columns = [
    { header: "Metric", key: "metric", width: 32 },
    { header: "Result", key: "result", width: 20 },
    { header: "Unit", key: "unit", width: 10 },
    { header: "Formula", key: "formula", width: 40 },
    { header: "Inputs in order", key: "inputs", width: 34 },
    { header: "Period", key: "period", width: 12 },
    { header: "Calculation status", key: "exceptionStatus", width: 25 },
    { header: "Input 1", key: "input1", width: 18 },
    { header: "Input 2", key: "input2", width: 18 },
    { header: "Input 3", key: "input3", width: 18 },
  ];
  styleHeaderRow(calcSheet.getRow(1));
  const marketIndex = input.calculatedMetrics.findIndex(m => m.metric === "Post-issue market cap at cap price" && m.exceptionStatus === "ok");
  const marketValue = input.calculatedMetrics[marketIndex]?.result;
  const market = marketValue == null ? undefined : { ref: `$B$${marketIndex + 2}`, value: marketValue };
  for (const m of input.calculatedMetrics) {
    const spec: [string[], string] | undefined = m.metric === "Return on equity %" && "closing_equity" in m.inputs
      ? [["net_profit","closing_equity"],"H@/I@*100"] : calculations.get(m.metric);
    const row = calcSheet.addRow({
      metric: m.metric,
      result: m.result,
      unit: m.unit ?? "",
      formula: m.formula,
      inputs: spec ? spec[0].join(" · ") : Object.entries(m.inputs)
        .map(([k, v]) => `${k}=${v}`)
        .join("; "),
      period: m.period ?? "",
      exceptionStatus: !spec && m.exceptionStatus === "ok" ? "snapshot only" : m.exceptionStatus,
    });
    row.height = 52;
    row.alignment = { wrapText: true, vertical: "middle" };
    if (!spec) continue;
    const [keys, expression] = spec;
    const n = row.number;
    keys.forEach((key, index) => {
      const value = m.inputs[key];
      if (value == null || !Number.isFinite(value)) return;
      const linked = operandLink(key, m, facts, market);
      const cell = row.getCell(8 + index);
      cell.value = linked ? { formula: linked, result: value } : value;
      cell.font = { color: { argb: linked ? "FF047857" : "FF1D4ED8" } };
      cell.numFmt = "#,##0.00####";
    });
    const result = row.getCell("result");
    if (m.exceptionStatus !== "ok" || m.result == null || !Number.isFinite(m.result)
        || keys.some(key => !Number.isFinite(m.inputs[key]))) {
      result.value = "Review";
      if (m.exceptionStatus === "ok") row.getCell("exceptionStatus").value = "insufficient_inputs";
      continue;
    }
    const required = keys.length === 3
      ? `COUNT(H${n}:J${n})=3,H${n}>=0,I${n}>=0,J${n}>0` : `COUNT(H${n}:I${n})=2,I${n}>0`;
    result.value = {
      formula: `IFERROR(IF(AND(${required}),${expression.replaceAll("@", String(n))},"Review"),"Review")`,
      result: m.result,
    };
    result.numFmt = "#,##0.00";
    row.getCell("exceptionStatus").value = { formula: `IF(ISNUMBER(B${n}),"ok","Check inputs")`, result: "ok" };
  }
  // Highlight any row whose exception status isn't "ok" — a reviewer should see
  // these at a glance, never discover them by reading every row.
  calcSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const status = row.getCell("exceptionStatus").value;
    if (typeof status === "string" && status !== "ok") {
      row.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
      });
    }
  });

  // --- Sheet 4: Policy Tests (the 7 mandatory checks + limits) ---
  const policySheet = wb.addWorksheet("Policy Tests");
  policySheet.columns = [
    { header: "Rule", key: "rule", width: 40 },
    { header: "Policy Clause", key: "policyClause", width: 36 },
    { header: "Threshold", key: "threshold", width: 30 },
    { header: "Actual Value", key: "actualValue", width: 30 },
    { header: "Status at export", key: "status", width: 22 },
    { header: "Reviewer Note", key: "reviewerNote", width: 30 },
  ];
  styleHeaderRow(policySheet.getRow(1));
  for (const c of input.complianceTests) {
    const row = policySheet.addRow({
      rule: c.rule,
      policyClause: c.policyClause,
      threshold: c.threshold,
      actualValue: c.actualValue,
      status: c.status,
      reviewerNote: c.reviewerNote ?? "",
    });
    const color = c.status === "pass" ? "FFD1FAE5" : c.status === "fail" ? "FFFEE2E2" : "FFFEF3C7";
    row.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
    });
  }

  // --- Sheet 5: Exception Report ---
  const exceptionSheet = wb.addWorksheet("Exception Report");
  exceptionSheet.columns = [
    { header: "ID", key: "id", width: 12 },
    { header: "Kind", key: "kind", width: 22 },
    { header: "Description", key: "description", width: 50 },
    { header: "Related Field", key: "relatedField", width: 24 },
    { header: "Severity", key: "severity", width: 12 },
    { header: "Resolved", key: "resolved", width: 10 },
    { header: "Resolution", key: "resolution", width: 50 },
  ];
  styleHeaderRow(exceptionSheet.getRow(1));
  for (const e of input.exceptions) {
    exceptionSheet.addRow({
      id: e.id,
      kind: e.kind,
      description: e.description,
      relatedField: e.relatedField ?? "",
      severity: e.severity,
      resolved: e.resolved ? "Yes" : "No",
      resolution: e.resolution ? `${e.resolution.reviewer}: ${e.resolution.rationale} (${e.resolution.timestamp})` : "",
    });
  }

  for (const sheet of [extractedSheet, calcSheet, policySheet, exceptionSheet]) {
    sheet.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
    sheet.getRow(1).height = 24;
    sheet.eachRow((row, index) => {
      if (index === 1 || sheet === calcSheet) return;
      row.alignment = { wrapText: true, vertical: "middle" };
      row.height = sheet === extractedSheet ? 44 : 65;
    });
  }
  return wb;
}
