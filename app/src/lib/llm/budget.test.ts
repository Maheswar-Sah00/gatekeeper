import { describe, it, expect } from "vitest";
import { actualCostUsd, assertAffordable, BudgetError, worstCaseCostUsd } from "./budget";

describe("budget guard", () => {
  it("prices Opus 5.5 worst case from input + full max_tokens", () => {
    // 100k in @ $4/M + 8k out @ $20/M = 0.40 + 0.16
    expect(worstCaseCostUsd("claude-opus-5-5", 100_000, 8_000)).toBeCloseTo(0.56, 6);
  });

  it("switches Haiku 5.5 to long-prompt pricing above 100K", () => {
    expect(worstCaseCostUsd("claude-haiku-5-5", 100_000, 0)).toBeCloseTo(0.01, 6);
    expect(worstCaseCostUsd("claude-haiku-5-5", 200_000, 0)).toBeCloseTo(0.1, 6);
  });

  it("refuses models that are not on the allowlist", () => {
    expect(() => worstCaseCostUsd("claude-fable-5-2", 10, 10)).toThrow(BudgetError);
  });

  it("charges cache writes at 1.25x and reads at 0.1x", () => {
    const c = actualCostUsd("claude-opus-5-5", {
      input_tokens: 1_000_000,
      output_tokens: 0,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    });
    expect(c).toBeCloseTo(4 + 5 + 0.4, 6);
  });

  it("blocks a call that would cross the cap, allows one that fits", () => {
    expect(() => assertAffordable(9.8, 0.3, 10)).toThrow(/would exceed/);
    expect(() => assertAffordable(9.5, 0.3, 10)).not.toThrow();
    expect(() => assertAffordable(0, 0.01, 0)).toThrow(/No budget cap/);
  });
});
