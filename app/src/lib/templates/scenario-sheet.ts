import type ExcelJS from "exceljs";
import { compare, limits, type Scenario } from "../case/scenario";

// Inputs and ceilings are supplied independently of policy approval. Workbook
// edits never update the case or the exported policy status.
export function addScenarioSheet(wb: ExcelJS.Workbook, x: Scenario) {
  const bands = compare(x);
  const sheet = wb.addWorksheet("Bid Scenarios", { views: [{ state: "frozen", ySplit: 3 }] });
  wb.calcProperties.fullCalcOnLoad = true;
  sheet.columns = [34, 29, 28, 28].map(width => ({ width }));
  const currency = '"₹"#,##0.00;[Red]("₹"#,##0.00);"₹"0.00';
  const number = "#,##0";
  const cell = (address: string) => sheet.getCell(address);
  const section = (row: number, labels: string[]) => {
    const r = sheet.getRow(row);
    r.values = labels;
    r.height = 25;
    r.eachCell(c => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123E43" } };
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.alignment = { vertical: "middle" };
    });
  };
  const input = (address: string, value: number | string, format?: string) => {
    const c = cell(address);
    c.value = value;
    c.font = { bold: true, color: { argb: "FF1D4ED8" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
    if (format) c.numFmt = format;
  };
  const formula = (address: string, expression: string, result: string | number, format?: string) => {
    const c = cell(address);
    c.value = { formula: `IFERROR(IF($B$24="Valid",${expression},"Review"),"Review")`, result };
    if (format) c.numFmt = format;
  };

  section(1, ["Bid scenarios", "What-if only", "Editable inputs in blue", "Amounts in rupees"]);
  cell("A2").value = "Source at export";
  sheet.mergeCells("B2:D2");
  cell("B2").value = x.source;
  cell("B2").alignment = { wrapText: true };
  sheet.getRow(2).height = 65;
  cell("A3").value = "As of (source)";
  cell("B3").value = x.asOf;
  cell("A4").value = "Lock budget or lots";
  input("B4", x.mode);
  cell("B4").dataValidation = { type: "list", formulae: ['"budget,lots"'], allowBlank: false };
  cell("A5").value = "Locked amount (₹) or lot count";
  input("B5", x.amount, "#,##0.00");
  cell("A6").value = "Shares per lot";
  input("B6", x.lot, number);
  section(7, ["Band comparison", "Unit", "Floor", "Cap"]);
  [
    ["Price per share", "₹"], ["Cash per lot", "₹"], ["Bid lots", "Whole lots"],
    ["Quantity", "Shares"], ["Bid cash", "₹"], ["Unused budget", "₹ · budget mode only"],
    ["Ceiling capacity", "Whole lots"], ["Tightest balance", "₹ · negative = excess"],
    ["Scenario result", "Cash ceilings only"],
  ].forEach((values, i) => { sheet.getRow(i + 8).values = values; });
  section(17, ["Constraint", "Available before bid", "After floor bid", "After cap bid"]);
  limits.forEach(([key, label], i) => {
    cell(`A${18 + i}`).value = label;
    input(`B${18 + i}`, x[key], currency);
  });
  const minimum = Math.min(...limits.map(([k]) => x[k]));
  cell("A22").value = "Tightest ceiling";
  formula("B22", "MIN(B18:B21)", minimum, currency);
  cell("A23").value = "Binding constraints";
  sheet.mergeCells("B23:D23");
  // Use ordinary IF and concatenation to support older Excel versions and all ties.
  const binding = limits.map((_, i) => {
    const row = 18 + i;
    const prefix = i ? `IF(MIN(B18:B${row - 1})=$B$22," + ","")&` : "";
    return `IF(B${row}=$B$22,${prefix}A${row},"")`;
  }).join("&");
  formula("B23", binding, bands.cap.binding);
  cell("A24").value = "Input validation";
  const rules = [
    "COUNT(B5:B6,C8:D8,B18:B21)=8", "B5>0", "B5<=1000000000000", "B6>=1", "B6<=10000000", "INT(B6)=B6",
    'OR(B4="budget",AND(B4="lots",B5=INT(B5),B5*B6*D8<=1000000000000))',
    "C8>0", "D8>=C8", "D8<=1000000", "MIN(B18:B21)>=0", "MAX(B18:B21)<=1000000000000",
    ...["B5","C8","D8","B18","B19","B20","B21"].map(ref => `ROUND(${ref},2)=${ref}`),
  ];
  cell("B24").value = { formula: `IFERROR(IF(AND(${rules.join(",")}),"Valid","Review"),"Review")`, result: "Valid" };
  for (const [col, band] of [["C", bands.floor], ["D", bands.cap]] as const) {
    const costPaise = `(ROUND(${col}8*100,0)*$B$6)`;
    const cashPaise = `(${col}10*${costPaise})`;
    input(col + 8, band.price, currency);
    formula(col + 9, `${costPaise}/100`, Math.round(band.price * 100) * x.lot / 100, currency);
    formula(col + 10, `IF($B$4="lots",$B$5,INT(ROUND($B$5*100,0)/${costPaise}))`, band.lots, number);
    formula(col + 11, `${col}10*$B$6`, band.shares, number);
    formula(col + 12, `${cashPaise}/100`, band.cash, currency);
    formula(col + 13, `IF($B$4="budget",(ROUND($B$5*100,0)-${cashPaise})/100,"N/A")`, band.residual ?? "N/A", currency);
    formula(col + 14, `INT(ROUND($B$22*100,0)/${costPaise})`, band.maxLots, number);
    formula(col + 15, `(ROUND($B$22*100,0)-${cashPaise})/100`, band.balance, currency);
    formula(col + 16, `IF(${col}10=0,"Below one lot",IF(${col}15<0,"Over ceiling","Within ceilings"))`,
      band.lots === 0 ? "Below one lot" : band.balance < 0 ? "Over ceiling" : "Within ceilings");
    limits.forEach(([key], i) => {
      const row = 18 + i;
      formula(col + row, `(ROUND($B${row}*100,0)-${cashPaise})/100`,
        (Math.round(x[key] * 100) - Math.round(band.cash * 100)) / 100, currency);
    });
  }
  sheet.mergeCells("A26:D26");
  cell("A26").value = "Full-allotment stress case. Scenario edits do not change policy results or approvals. Return to Gatekeeper to save a revision.";
  cell("A26").alignment = { wrapText: true };
  sheet.getRow(26).height = 34;
  return sheet;
}
