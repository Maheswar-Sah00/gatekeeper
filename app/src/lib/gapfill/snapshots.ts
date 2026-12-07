// Dated, hashed snapshots of public pages (brief Task 1: "date- and time-stamped NSE/BSE and public-portal
// snapshots ... display the retrieval timestamp"). A snapshot is never edited; a new fetch is a new snapshot.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { SourcePage } from "../extraction/verify-citation";
import { APPROVED_DOMAINS, domainOf } from "./web-tools";

export interface Snapshot {
  id: string; // sha256 of the content, first 16 hex
  url: string;
  domain: string;
  sourceKind: string;
  hierarchyRank: number; // brief's source hierarchy: 1 RHP, 2 exchange/issuer/BRLM, 3 anchor filing, 4 policy/rating, 5 approved public snapshot
  retrievedAt: string;
  sha256: string;
  chars: number;
  approvedBy: string | null;
}

export const SNAP_DIR = path.resolve(process.cwd(), "../data/snapshots");

export function saveSnapshot(url: string, markdown: string, retrievedAt = new Date().toISOString()): Snapshot {
  const domain = domainOf(url);
  if (!domain) throw new Error(`Not an approved source: ${url}`);
  const sha256 = crypto.createHash("sha256").update(markdown).digest("hex");
  const meta: Snapshot = {
    id: sha256.slice(0, 16), url, domain, sourceKind: APPROVED_DOMAINS[domain]!.kind, hierarchyRank: APPROVED_DOMAINS[domain]!.rank,
    retrievedAt, sha256, chars: markdown.length, approvedBy: null,
  };
  fs.mkdirSync(SNAP_DIR, { recursive: true });
  fs.writeFileSync(path.join(SNAP_DIR, `${meta.id}.md`), markdown);
  fs.writeFileSync(path.join(SNAP_DIR, `${meta.id}.json`), JSON.stringify(meta, null, 2));
  return meta;
}

export function listSnapshots(): Snapshot[] {
  if (!fs.existsSync(SNAP_DIR)) return [];
  return fs.readdirSync(SNAP_DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), "utf8")) as Snapshot);
}

export function snapshotText(id: string): string {
  return fs.readFileSync(path.join(SNAP_DIR, `${id}.md`), "utf8");
}

/**
 * Snapshots the bank provides (brief: "approved, date- and time-stamped snapshots"). Drop files into
 * data/snapshots/inbox. The file's own modified time is its retrieval time; the name sets its rank in the
 * source hierarchy (nse/bse/exchange → 2, anchor → 3, otherwise approved public snapshot → 5).
 * PDFs keep their page numbers; scanned pages are OCR'd locally.
 */
export const INBOX = path.join(SNAP_DIR, "inbox");

export async function readInbox(): Promise<{ snap: Snapshot; pages: SourcePage[] }[]> {
  if (!fs.existsSync(INBOX)) return [];
  const out: { snap: Snapshot; pages: SourcePage[] }[] = [];
  for (const name of fs.readdirSync(INBOX).filter((f) => /\.(pdf|md|txt)$/i.test(f))) {
    const file = path.join(INBOX, name);
    const buf = fs.readFileSync(file);
    let pages: SourcePage[];
    if (/\.pdf$/i.test(name)) {
      const { ingestPdf } = await import("../ingestion/pdf-pages");
      const doc = await ingestPdf(file, name);
      pages = doc.pages;
      if (doc.needsOcr.length) {
        const { ocrPdfPages } = await import("../ingestion/ocr");
        const ocr = await ocrPdfPages(file, doc.needsOcr);
        pages = pages.map((p) => ocr.find((o) => o.page === p.page) ?? p);
      }
    } else {
      pages = snapshotPages(buf.toString("utf8"));
    }
    const lower = name.toLowerCase();
    const [rank, kind] = /nse|bse|exchange/.test(lower) ? [2, "exchange filing (provided)"] : /anchor/.test(lower) ? [3, "anchor filing (provided)"] : [5, "approved public snapshot (provided)"];
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    out.push({
      pages,
      snap: { id: sha256.slice(0, 16), url: `inbox/${name}`, domain: name, sourceKind: kind, hierarchyRank: rank, retrievedAt: fs.statSync(file).mtime.toISOString(), sha256, chars: buf.length, approvedBy: null },
    });
  }
  return out;
}

/** Split a snapshot into numbered sections so the same quote-on-page check works on web pages. */
export function snapshotPages(markdown: string, size = 3500): SourcePage[] {
  const out: SourcePage[] = [];
  const paras = markdown.split(/\n{2,}/);
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > size) { out.push({ page: out.length + 1, text: cur }); cur = ""; }
    cur += (cur ? "\n\n" : "") + p;
  }
  if (cur) out.push({ page: out.length + 1, text: cur });
  return out;
}
