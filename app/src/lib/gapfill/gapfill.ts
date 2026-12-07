// Gap-filling agent. For facts the RHP leaves as [●] (price band, anchor book), go to the next source in the
// brief's hierarchy: Exa finds the page on an approved domain, Firecrawl snapshots it (dated + hashed), Claude
// proposes value + section + verbatim quote, and the same code check as the RHP decides whether the quote is
// really in the snapshot. Agreeing sources become a one-click suggestion; disagreeing sources become a conflict.
// Nothing is applied without a reviewer.
import { extractFields } from "../extraction/extract-fields";
import { IPO_FIELDS, type FieldSpec } from "../extraction/field-specs";
import type { SourcePage } from "../extraction/verify-citation";
import { readInbox, saveSnapshot, snapshotPages, snapshotText, type Snapshot } from "./snapshots";
import { exaSearch, firecrawlScrape, resetRunCounters, ToolUnavailable } from "./web-tools";

const base = (k: string) => IPO_FIELDS.find((f) => f.key === k)!;

export const WEB_FIELDS: FieldSpec[] = [
  base("price_band_low"),
  base("price_band_high"),
  { key: "anchor_amount_cr", label: "Amount raised from anchor investors", unit: "₹ crore", critical: false, hint: "anchor allocation announcement / exchange circular / news of the anchor book", find: /anchor/i },
  { key: "anchor_investor_count", label: "Number of anchor investors allotted", unit: "investors", critical: false, hint: "anchor allocation announcement", find: /anchor/i },
  { key: "anchor_price", label: "Anchor allocation price", unit: "₹/share", critical: false, hint: "anchor allocation announcement", find: /anchor/i },
];

export interface Candidate {
  value: string | number;
  quote: string;
  section: number;
  snapshotId: string;
  url: string;
  domain: string;
  sourceKind: string;
  rank: number;
  retrievedAt: string;
}

export interface Suggestion {
  key: string;
  label: string;
  unit: string | null;
  status: "agreed" | "conflict";
  candidates: Candidate[];
}

export interface GapFillResult {
  ranAt: string;
  queries: string[];
  snapshots: Snapshot[];
  suggestions: Suggestion[];
  skipped: string | null; // why the agent did not run (missing key, cap)
  costUsd: number;
}

const same = (a: string | number, b: string | number) => {
  const na = Number(String(a).replace(/[,₹\s]/g, "")), nb = Number(String(b).replace(/[,₹\s]/g, ""));
  return Number.isFinite(na) && Number.isFinite(nb) ? Math.abs(na - nb) < 1e-9 : String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
};

/** Group verified candidates per field; any disagreement is a conflict (brief Task 3: never silently pick). Pure; tested. */
export function reconcile(specs: FieldSpec[], found: { key: string; c: Candidate }[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const s of specs) {
    const cs = found.filter((f) => f.key === s.key).map((f) => f.c).sort((a, b) => a.rank - b.rank);
    if (!cs.length) continue;
    const agreed = cs.every((c) => same(c.value, cs[0]!.value));
    out.push({ key: s.key, label: s.label, unit: s.unit, status: agreed ? "agreed" : "conflict", candidates: cs });
  }
  return out;
}

/** Claude proposes from one snapshot; only quotes code finds in the snapshot become candidates. */
async function candidatesFrom(snap: Snapshot, pages: SourcePage[], res: GapFillResult): Promise<{ key: string; c: Candidate }[]> {
  const x = await extractFields(pages, `${snap.domain} snapshot ${snap.id}`, WEB_FIELDS, { maxTokens: 4000 });
  res.costUsd += x.costUsd;
  const out: { key: string; c: Candidate }[] = [];
  for (const p of x.proposals) {
    const check = x.checks[p.key];
    if (!(check === "verified" || check === "page_corrected") || !p.quote) continue;
    out.push({
      key: p.key,
      c: {
        value: p.numeric_value ?? p.value ?? "", quote: p.quote, section: p.page ?? 1, snapshotId: snap.id, url: snap.url,
        domain: snap.domain, sourceKind: snap.sourceKind, rank: snap.hierarchyRank, retrievedAt: snap.retrievedAt,
      },
    });
  }
  return out;
}

/**
 * Default: read the snapshots the bank provides (data/snapshots/inbox: price-band advert, NSE issue information,
 * anchor letter — PDF, scanned PDF or text). Live web fetch (Exa + Firecrawl) runs only when the bank has
 * authorised it (GAPFILL_LIVE=1), as the brief requires ("approved, time-stamped snapshots if live scraping is
 * not authorised").
 */
export async function fillGaps(issuer: string, opts: { since?: string; maxPages?: number; live?: boolean } = {}): Promise<GapFillResult> {
  resetRunCounters();
  const live = opts.live ?? process.env.GAPFILL_LIVE === "1";
  const ranAt = new Date().toISOString();
  const queries = live ? [`${issuer} IPO price band`, `${issuer} IPO anchor investors allocation`] : [];
  const res: GapFillResult = { ranAt, queries, snapshots: [], suggestions: [], skipped: null, costUsd: 0 };
  const found: { key: string; c: Candidate }[] = [];

  for (const item of await readInbox()) {
    res.snapshots.push(item.snap);
    found.push(...(await candidatesFrom(item.snap, item.pages, res)));
  }

  if (live) {
    try {
      const urls = new Set<string>();
      for (const q of queries) for (const h of await exaSearch(q, { since: opts.since, num: 5 })) urls.add(h.url);
      for (const url of [...urls].slice(0, opts.maxPages ?? 4)) {
        let snap: Snapshot;
        try {
          const page = await firecrawlScrape(url);
          snap = saveSnapshot(page.finalUrl, page.markdown);
        } catch (e) {
          if (e instanceof ToolUnavailable) throw e;
          continue; // one bad page does not stop the run
        }
        res.snapshots.push(snap);
        found.push(...(await candidatesFrom(snap, snapshotPages(snapshotText(snap.id)), res)));
      }
    } catch (e) {
      if (e instanceof ToolUnavailable) res.skipped = `live fetch: ${e.message}`;
      else throw e;
    }
  } else if (!res.snapshots.length) {
    res.skipped = "no provided snapshots in data/snapshots/inbox, and live web fetch is not authorised (GAPFILL_LIVE=0)";
  }
  res.suggestions = reconcile(WEB_FIELDS, found);
  return res;
}
