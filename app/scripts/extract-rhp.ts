// Run: npx tsx scripts/extract-rhp.ts            (after scripts/ingest-rhp.ts)
// Sends only retrieved pages; the budget guard prices the call before it is made.
process.loadEnvFile(".env.local");
import fs from "node:fs";
import path from "node:path";
import { extractFields } from "../src/lib/extraction/extract-fields";
import { IPO_FIELDS } from "../src/lib/extraction/field-specs";
import { selectPages } from "../src/lib/extraction/select-pages";
import type { IngestedDocument } from "../src/lib/ingestion/pdf-pages";

async function main() {
  const dir = path.resolve(__dirname, "../../data/processed");
  const doc = JSON.parse(fs.readFileSync(path.join(dir, "Tonbo_RHP.pages.json"), "utf8")) as IngestedDocument;
  const pages = selectPages(doc.pages, IPO_FIELDS);
  const chars = pages.reduce((s, p) => s + p.text.length, 0);
  console.log(`sending ${pages.length}/${doc.pageCount} pages (~${Math.round(chars / 4).toLocaleString()} tokens): ${pages.map((p) => p.page).join(",")}`);
  const t0 = Date.now();
  const r = await extractFields(pages, doc.fileName, IPO_FIELDS, { maxTokens: 16000 });
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  fs.writeFileSync(
    path.join(dir, "Tonbo_RHP.extraction.json"),
    JSON.stringify({ sha256: doc.sha256, pagesSent: pages.map((p) => p.page), seconds: Number(secs), ...r }, null, 1)
  );
  for (const rec of r.records) console.log(`${r.checks[IPO_FIELDS.find((f) => f.label === rec.fieldName)!.key]!.padEnd(22)} ${rec.fieldName} = ${String(rec.value).slice(0, 70)} (${rec.pageOrSection})`);
  const counts = Object.values(r.checks).reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {});
  console.log(counts);
  console.log(`${secs}s, this call $${r.costUsd.toFixed(4)}, total spent $${r.spentUsd.toFixed(4)}`);
}
main().catch((e) => {
  console.error(e instanceof Error ? `${e.constructor.name}: ${e.message}` : e);
  process.exit(1);
});
