// Hard spend guard for the Claude API. Enforced in code before every call:
// a prompt that says "be cheap" is not enforcement. Pure functions only, so it is unit-tested.

/** USD per 1M tokens. Only models listed here may be called (allowlist). */
export const PRICES: Record<string, { input: number; output: number; longInput?: number; longOutput?: number; longThreshold?: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  // Haiku 5.5 is priced higher above 100K prompt tokens.
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longInput: 0.5, longOutput: 2.5, longThreshold: 100_000 },
};

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export class BudgetError extends Error {}

function rates(model: string, promptTokens: number) {
  const p = PRICES[model];
  if (!p) throw new BudgetError(`Model "${model}" is not on the allowlist (${Object.keys(PRICES).join(", ")}).`);
  const long = p.longThreshold !== undefined && promptTokens > p.longThreshold;
  return { input: long ? p.longInput! : p.input, output: long ? p.longOutput! : p.output };
}

/** Worst case for one call: every input token at full price + the full max_tokens of output (thinking included). */
export function worstCaseCostUsd(model: string, inputTokens: number, maxTokens: number): number {
  const r = rates(model, inputTokens);
  return (inputTokens * r.input + maxTokens * r.output) / 1_000_000;
}

/** Actual cost from the API's usage block. Cache writes 1.25x, cache reads 0.1x of input price. */
export function actualCostUsd(model: string, u: Usage): number {
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const prompt = u.input_tokens + cacheWrite + cacheRead;
  const r = rates(model, prompt);
  return (u.input_tokens * r.input + cacheWrite * r.input * 1.25 + cacheRead * r.input * 0.1 + u.output_tokens * r.output) / 1_000_000;
}

/** Throws unless spent + worst case stays within the cap. */
export function assertAffordable(spentUsd: number, worstCaseUsd: number, capUsd: number): void {
  if (!(capUsd > 0)) throw new BudgetError("No budget cap set (AUREKA_BUDGET_USD).");
  if (spentUsd + worstCaseUsd > capUsd) {
    throw new BudgetError(
      `Refused: spent $${spentUsd.toFixed(4)} + worst case $${worstCaseUsd.toFixed(4)} would exceed the $${capUsd.toFixed(2)} cap.`
    );
  }
}
