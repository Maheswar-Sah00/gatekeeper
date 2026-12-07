// The only way code in this project calls Claude. Every call goes:
// allowlist → free token count → worst-case price check against the ledger → call → record actual cost.
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { actualCostUsd, assertAffordable, worstCaseCostUsd } from "./budget";
import { traceGeneration } from "./trace";

const LEDGER = path.resolve(process.cwd(), "data/spend-ledger.json");

export interface LedgerEntry {
  at: string;
  purpose: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export function readLedger(): LedgerEntry[] {
  if (!fs.existsSync(LEDGER)) return [];
  return JSON.parse(fs.readFileSync(LEDGER, "utf8")) as LedgerEntry[];
}

export function spentUsd(): number {
  return readLedger().reduce((s, e) => s + e.costUsd, 0);
}

function appendLedger(e: LedgerEntry) {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  fs.writeFileSync(LEDGER, JSON.stringify([...readLedger(), e], null, 2));
}

export function configuredModel(): string {
  return process.env.AUREKA_MODEL || "claude-opus-5-5";
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic();
  return client;
}

export type GuardedParams = Anthropic.MessageCreateParamsNonStreaming;

/** Run `call` only if the worst case fits the remaining budget; record what it actually cost. */
export async function guarded<T extends { usage: Anthropic.Usage }>(
  purpose: string,
  params: GuardedParams,
  call: (c: Anthropic, p: GuardedParams) => Promise<T>
): Promise<{ result: T; costUsd: number; spentUsd: number }> {
  const cap = Number(process.env.AUREKA_BUDGET_USD ?? "0");
  const c = getClient();
  // count_tokens is free; it also rejects unknown models before we spend anything.
  const { input_tokens } = await c.messages.countTokens({
    model: params.model,
    system: params.system,
    messages: params.messages,
    ...(params.output_config ? { output_config: params.output_config } : {}),
  } as Anthropic.MessageCountTokensParams);
  const worst = worstCaseCostUsd(params.model, input_tokens, params.max_tokens);
  assertAffordable(spentUsd(), worst, cap);

  const start = new Date();
  const result = await call(c, params);
  const cost = actualCostUsd(params.model, result.usage);
  await traceGeneration({
    name: purpose,
    model: params.model,
    start,
    end: new Date(),
    inputTokens: result.usage.input_tokens,
    outputTokens: result.usage.output_tokens,
    costUsd: cost,
    input: `${input_tokens} prompt tokens (worst-case cost checked: $${worst.toFixed(4)})`,
    output: JSON.stringify((result as unknown as { parsed_output?: unknown }).parsed_output ?? null),
  });
  appendLedger({
    at: new Date().toISOString(),
    purpose,
    model: params.model,
    inputTokens: result.usage.input_tokens,
    outputTokens: result.usage.output_tokens,
    costUsd: cost,
  });
  return { result, costUsd: cost, spentUsd: spentUsd() };
}
