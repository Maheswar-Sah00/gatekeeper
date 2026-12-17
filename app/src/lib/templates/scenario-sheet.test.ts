import ExcelJS from "exceljs";
import { describe, it, expect } from "vitest";
import type { Scenario } from "../case/scenario";
import { addScenarioSheet } from "./scenario-sheet";

const example: Scenario = {
  floor: 650, cap: 700, lot: 20, amount: 70_000_000, mode: "budget", issuer: 72_000_000,
  annual: 72_000_000, exposure: 100_000_000, group: 74_000_000,
  source: "Synthetic limits and price notice", asOf: "2025-12-12",
};

describe("Bid Scenarios workbook", () => {
  it("preserves dated evidence, both tied ceilings, price formulas and cache on serialization", async () => {
    const wb = new ExcelJS.Workbook();
    addScenarioSheet(wb, example);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await wb.xlsx.writeBuffer());
    const s = reopened.getWorksheet("Bid Scenarios")!;
    expect(s.getCell("B2").value).toBe(example.source);
    expect(s.getCell("B3").value).toBe(example.asOf);
    expect(s.getCell("B23").result).toBe("Issuer + Annual");
    expect(s.getCell("B23").formula).toContain("B21=$B$22");
    expect(s.getCell("C10").result).toBe(5384);
    expect(s.getCell("D10").result).toBe(5000);
    expect(s.getCell("C13").result).toBe(8000);
    expect(s.getCell("D13").result).toBe(0);
    expect(s.getCell("D15").result).toBe(2_000_000);
    expect(s.getCell("D10").formula).toContain("ROUND(D8*100,0)");
    expect(s.getCell("D18").formula).toContain("$B18*100");
    expect(s.getCell("B24").formula).toContain("D8>=C8");
  });

  it("flags the cap breach when quantity stays fixed", () => {
    const s = addScenarioSheet(new ExcelJS.Workbook(), { ...example, mode: "lots", amount: 5384 });
    expect(s.getCell("D11").result).toBe(107680);
    expect(s.getCell("D12").result).toBe(75_376_000);
    expect(s.getCell("D13").result).toBe("N/A");
    expect(s.getCell("D15").result).toBe(-3_376_000);
    expect(s.getCell("D21").result).toBe(-1_376_000);
    expect(s.getCell("C16").result).toBe("Within ceilings");
    expect(s.getCell("D16").result).toBe("Over ceiling");
  });

  it("retains paise and handles an amount below one lot", () => {
    const s = addScenarioSheet(new ExcelJS.Workbook(), { ...example, floor: 0.29, cap: 0.30, lot: 10, amount: 2.90 });
    expect(s.getCell("C10").result).toBe(1);
    expect(s.getCell("C12").result).toBe(2.90);
    expect(s.getCell("D16").result).toBe("Below one lot");
  });
});
