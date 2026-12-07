// OCR the pages the text pass marked as image-only, and merge them into the pages file.
// Run: npx tsx scripts/ocr-pages.ts ../data/raw/Tonbo_RHP.pdf      (free, local)
import fs from "node:fs";
import path from "node:path";
import { ocrPdfPages } from "../src/lib/ingestion/ocr";
import type { IngestedDocument } from "../src/lib/ingestion/pdf-pages";

async function main() {
  const file = path.resolve(process.argv[2] ?? "../data/raw/Tonbo_RHP.pdf");
  const pagesFile = path.resolve(__dirname, "../../data/processed", path.basename(file).replace(/\.pdf$/i, ".pages.json"));
  const doc = JSON.parse(fs.readFileSync(pagesFile, "utf8")) as IngestedDocument & { ocr?: Record<number, number> };
  const targets = process.argv[3] ? process.argv[3].split(",").map(Number) : doc.needsOcr;
  console.log(`OCR on pages: ${targets.join(", ") || "none"}`);
  const t0 = Date.now();
  const res = await ocrPdfPages(file, targets);
  doc.ocr = doc.ocr ?? {};
  for (const r of res) {
    const p = doc.pages.find((x) => x.page === r.page);
    if (p) p.text = r.text;
    doc.ocr[r.page] = r.ocrConfidence;
    console.log(`p.${r.page}: confidence ${r.ocrConfidence}%, ${r.text.length} chars — "${r.text.replace(/\s+/g, " ").slice(0, 140)}…"`);
  }
  fs.writeFileSync(pagesFile, JSON.stringify(doc, null, 1));
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s; merged into ${pagesFile}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
