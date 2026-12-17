import { describe, it, expect } from "vitest";
import {
  revenueGrowthPct,
  ebitdaMarginPct,
  debtToEquity,
  peRatio,
  evToEbitda,
  anchorConcentrationPct,
} from "./financial-metrics";

describe("financial metrics — deterministic, formula-transparent", () => {
  it("computes revenue growth on unrounded inputs", () => {
    const m = revenueGrowthPct(469.37, 412.1, "FY25");
    expect(m.exceptionStatus).toBe("ok");
    expect(m.result).toBeCloseTo(((469.37 - 412.1) / 412.1) * 100, 6);
  });

  it("flags division by zero instead of returning Infinity", () => {
    const m = ebitdaMarginPct(50, 0, "FY25");
    expect(m.exceptionStatus).toBe("division_by_zero");
    expect(m.result).toBeNull();
  });

  it("flags a negative-equity denominator on debt-to-equity", () => {
    const m = debtToEquity(100, -20, "FY25");
    expect(m.exceptionStatus).toBe("negative_denominator");
  });

  it("flags P/E as non-comparable when earnings are negative", () => {
    const m = peRatio(2850, -10, "FY25");
    expect(m.exceptionStatus).toBe("negative_denominator");
  });

  it("flags EV/EBITDA as non-comparable when EBITDA is zero", () => {
    const m = evToEbitda(3000, 0, "FY25");
    expect(m.exceptionStatus).toBe("division_by_zero");
  });

  it("marks insufficient_inputs rather than computing on a missing value", () => {
    // @ts-expect-error - deliberately passing undefined to prove the guard fires
    const m = anchorConcentrationPct(undefined, 100, "Anchor");
    expect(m.exceptionStatus).toBe("insufficient_inputs");
    expect(m.result).toBeNull();
  });
});
