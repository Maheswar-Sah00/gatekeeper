// Run: npx tsx scripts/ingest-rhp.ts ../data/raw/Tonbo_RHP.pdf
// Writes ../data/processed/<name>.pages.json (page-numbered text) — no API calls, free.
import fs from "node:fs";
import path from "node:path";
import { ingestPdf } from "../src/lib/ingestion/pdf-pages";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: ingest-rhp.ts <pdf>");
  const doc = await ingestPdf(path.resolve(file));
  const out = path.resolve(__dirname, "../../data/processed", path.basename(file).replace(/\.pdf$/i, ".pages.json"));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(doc, null, 1));
  const chars = doc.pages.reduce((s, p) => s + p.text.length, 0);
  console.log(`${doc.fileName}: ${doc.pageCount} pages, ${chars.toLocaleString()} chars (~${Math.round(chars / 4).toLocaleString()} tokens), sha256 ${doc.sha256.slice(0, 16)}…`);
  console.log(`pages needing OCR: ${doc.needsOcr.length ? doc.needsOcr.join(", ") : "none"}`);
  console.log(`wrote ${out}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
