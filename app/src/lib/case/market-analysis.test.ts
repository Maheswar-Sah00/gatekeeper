import { describe, expect, it } from "vitest";
import { getTonboValuation, marketSchema, marketSummary, sampleMarket } from "./market-analysis";

describe("Dated market snapshots", () => {
  const clone = () => structuredClone(sampleMarket);
  it("labels synthetic rows and calculates concentration by shares and median by issuer", () => {
    const lines = marketSummary(clone()).join("\n");
    expect(lines).toContain("SYNTHETIC EXAMPLE");
    expect(lines).toContain("Largest Example A 45.00%");
    expect(lines).toContain("Unclassified 20.00%");
    expect(lines).toContain("2/2 comparable");
    expect(lines).toContain("35.00×");
    expect(lines).toContain("At median");
  });

  it("rejects duplicate investors and totals that fail reconciliation", () => {
    const s = clone();
    s.anchors!.totalShares++;
    expect(marketSchema.safeParse(s).success).toBe(false);
    s.anchors!.totalShares--;
    s.anchors!.allocations[1]!.name = "example   A";
    expect(marketSchema.safeParse(s).success).toBe(false);
  });

  it("refuses fabricated coverage when sources, dates or rows are missing", () => {
    const s = clone();
    delete s.anchors;
    expect(marketSummary(s)[0]).toContain("No allocation");
    s.valuation!.peers[0]!.source.locator = " ";
    expect(marketSchema.safeParse(s).success).toBe(false);
    delete s.valuation;
    expect(marketSchema.safeParse(s).success).toBe(false);
    expect(marketSchema.safeParse({ ...sampleMarket, retrievedAt: "2026-01-01T00:00:00Z" }).success).toBe(false);
  });

  it("excludes nonpositive EPS and incompatible date, year, basis and accounting scope", () => {
    for (const patch of [{ epsRs: 0 }, { priceDate: "2026-10-06" }, { period: "FY2025" },
      { basis: "basic" }, { scope: "standalone" }]) {
      const s = clone();
      Object.assign(s.valuation!.peers[0]!, patch);
      const lines = marketSummary(s).join("\n");
      expect(lines).toContain("1/2 comparable");
      expect(lines).toContain("12.50% discount");
      expect(lines).toContain("excluded");
    }
    const s = clone();
    s.valuation!.epsRs = -10;
    expect(marketSummary(s).join("\n")).toContain("Relative comparison unavailable");
  });

  it("matches the historical Tonbo RHP P/E table using comparable peers only", () => {
    expect(getTonboValuation(700, "")).toEqual([]);
    const lines = getTonboValuation(700, "Illustrative cap").join("\n");
    expect(lines).toContain("78.83×");
    expect(lines).toContain("4/5 comparable");
    expect(lines).toContain("PDF p.146");
    expect(lines).toContain("Data Patterns (India) (excluded");
    expect(lines).toContain("2026-10-07");
  });
});
