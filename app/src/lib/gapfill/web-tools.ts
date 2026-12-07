// Exa (YC S21) finds where a missing fact is published; Firecrawl (YC S22) takes a dated snapshot of it.
// Both are guarded like the model: approved domains only, a hard cap on calls per run, every call logged.
import fs from "node:fs";
import path from "node:path";

/** The brief's permitted public sources (exchange, regulator, issuer/BRLM/registrar, rating agencies, approved portals, the ad's newspapers). */
export const APPROVED_DOMAINS: Record<string, { rank: number; kind: string }> = {
  "nseindia.com": { rank: 2, kind: "exchange filing" },
  "bseindia.com": { rank: 2, kind: "exchange filing" },
  "sebi.gov.in": { rank: 2, kind: "regulator filing" },
  "tonboimaging.com": { rank: 2, kind: "issuer" },
  "jmfl.com": { rank: 2, kind: "lead manager" },
  "iiflcap.com": { rank: 2, kind: "lead manager" },
  "kfintech.com": { rank: 2, kind: "registrar" },
  "crisil.com": { rank: 4, kind: "rating rationale" },
  "crisilratings.com": { rank: 4, kind: "rating rationale" },
  "financialexpress.com": { rank: 5, kind: "price band advert / news" },
  "chittorgarh.com": { rank: 5, kind: "approved public snapshot" },
  "investorgain.com": { rank: 5, kind: "approved public snapshot" },
};

export function domainOf(url: string): string | null {
  const host = new URL(url).hostname.toLowerCase();
  return Object.keys(APPROVED_DOMAINS).find((d) => host === d || host.endsWith(`.${d}`)) ?? null;
}

const LEDGER = path.resolve(process.cwd(), "data/tool-ledger.json");
const CAPS = { exa: Number(process.env.EXA_MAX_CALLS_PER_RUN ?? 8), firecrawl: Number(process.env.FIRECRAWL_MAX_CALLS_PER_RUN ?? 10) };
const used = { exa: 0, firecrawl: 0 };
export function resetRunCounters() { used.exa = 0; used.firecrawl = 0; }

function log(tool: "exa" | "firecrawl", detail: string, ok: boolean, costNote: string) {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  const prev = fs.existsSync(LEDGER) ? (JSON.parse(fs.readFileSync(LEDGER, "utf8")) as unknown[]) : [];
  fs.writeFileSync(LEDGER, JSON.stringify([...prev, { at: new Date().toISOString(), tool, detail, ok, costNote }], null, 2));
}

function guard(tool: "exa" | "firecrawl", keyVar: string): string {
  const key = process.env[keyVar];
  if (!key) throw new ToolUnavailable(`${keyVar} is not set`);
  if (used[tool] >= CAPS[tool]) throw new ToolUnavailable(`${tool} call cap (${CAPS[tool]} per run) reached`);
  used[tool]++;
  return key;
}

export class ToolUnavailable extends Error {}

export interface SearchHit { url: string; title: string; publishedDate: string | null; highlights: string[] }

export async function exaSearch(query: string, opts: { domains?: string[]; since?: string; num?: number } = {}): Promise<SearchHit[]> {
  const key = guard("exa", "EXA_API_KEY");
  const body = {
    query,
    type: "auto",
    numResults: opts.num ?? 5,
    includeDomains: opts.domains ?? Object.keys(APPROVED_DOMAINS),
    ...(opts.since ? { startPublishedDate: opts.since } : {}),
    contents: { highlights: true },
  };
  const r = await fetch("https://api.exa.ai/search", { method: "POST", headers: { "x-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as { results?: { url: string; title?: string; publishedDate?: string; highlights?: string[] }[]; costDollars?: { total?: number }; error?: string };
  log("exa", query, r.ok, `$${j.costDollars?.total ?? "?"}`);
  if (!r.ok) throw new Error(`Exa ${r.status}: ${j.error ?? "error"}`);
  // Only approved sources survive, whatever the search engine returned.
  return (j.results ?? []).filter((x) => domainOf(x.url)).map((x) => ({ url: x.url, title: x.title ?? x.url, publishedDate: x.publishedDate ?? null, highlights: x.highlights ?? [] }));
}

export async function firecrawlScrape(url: string): Promise<{ markdown: string; finalUrl: string }> {
  if (!domainOf(url)) throw new Error(`Not an approved source: ${url}`);
  const key = guard("firecrawl", "FIRECRAWL_API_KEY");
  const r = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
  });
  const j = (await r.json()) as { success?: boolean; data?: { markdown?: string; metadata?: { sourceURL?: string; url?: string } }; error?: string };
  log("firecrawl", url, r.ok && !!j.success, "1 credit/page");
  if (!r.ok || !j.success || !j.data?.markdown) throw new Error(`Firecrawl ${r.status}: ${j.error ?? "no content"}`);
  return { markdown: j.data.markdown, finalUrl: j.data.metadata?.url ?? j.data.metadata?.sourceURL ?? url };
}
