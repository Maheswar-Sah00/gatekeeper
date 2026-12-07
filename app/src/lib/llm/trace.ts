// Langfuse (YC W23, open source, self-hostable): every Claude call becomes a traced "generation" with model,
// tokens, cost and the purpose; eval results are posted as scores. Plain OTLP/HTTP JSON, no SDK.
// Key-gated: without LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY nothing is sent.
import crypto from "node:crypto";

const host = () => (process.env.LANGFUSE_HOST ?? "https://cloud.langfuse.com").replace(/\/$/, "");
const auth = () => {
  const pk = process.env.LANGFUSE_PUBLIC_KEY, sk = process.env.LANGFUSE_SECRET_KEY;
  return pk && sk ? `Basic ${Buffer.from(`${pk}:${sk}`).toString("base64")}` : null;
};
export const tracingOn = () => auth() !== null;

const attr = (key: string, v: string | number) => ({ key, value: typeof v === "number" ? (Number.isInteger(v) ? { intValue: v } : { doubleValue: v }) : { stringValue: v } });
const nanos = (d: Date) => `${BigInt(d.getTime()) * 1_000_000n}`;

export interface GenerationTrace {
  name: string;
  model: string;
  start: Date;
  end: Date;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  input: string;
  output: string;
  metadata?: Record<string, string | number>;
}

/** Returns the trace id (also when tracing is off, so the ledger can still reference it). */
export async function traceGeneration(g: GenerationTrace): Promise<string> {
  const traceId = crypto.randomBytes(16).toString("hex");
  const a = auth();
  if (!a) return traceId;
  const span = {
    traceId,
    spanId: crypto.randomBytes(8).toString("hex"),
    name: g.name,
    kind: 3,
    startTimeUnixNano: nanos(g.start),
    endTimeUnixNano: nanos(g.end),
    attributes: [
      attr("langfuse.observation.type", "generation"),
      attr("langfuse.trace.name", `gatekeeper: ${g.name}`),
      attr("gen_ai.request.model", g.model),
      attr("langfuse.observation.usage_details", JSON.stringify({ input: g.inputTokens, output: g.outputTokens })),
      attr("langfuse.observation.cost_details", JSON.stringify({ total: g.costUsd })),
      attr("langfuse.observation.input", g.input.slice(0, 4000)),
      attr("langfuse.observation.output", g.output.slice(0, 8000)),
      ...Object.entries(g.metadata ?? {}).map(([k, v]) => attr(`langfuse.observation.metadata.${k}`, v)),
    ],
  };
  const body = { resourceSpans: [{ resource: { attributes: [attr("service.name", "gatekeeper")] }, scopeSpans: [{ scope: { name: "gatekeeper" }, spans: [span] }] }] };
  try {
    await fetch(`${host()}/api/public/otel/v1/traces`, {
      method: "POST",
      headers: { authorization: a, "content-type": "application/json", "x-langfuse-ingestion-version": "4" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    /* tracing must never break the pipeline */
  }
  return traceId;
}

export async function postScores(scores: { traceId?: string; name: string; value: number; comment?: string }[]): Promise<boolean> {
  const a = auth();
  if (!a) return false;
  const r = await fetch(`${host()}/api/public/scores`, {
    method: "POST",
    headers: { authorization: a, "content-type": "application/json" },
    body: JSON.stringify(scores.map((s) => ({ ...s, dataType: "NUMERIC", environment: "gatekeeper-eval" }))),
  });
  return r.ok;
}
