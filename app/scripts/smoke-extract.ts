// Tiny live check of key + budget guard + extraction + citation verifier. Worst case ≈ $0.05.
// Run: npx tsx scripts/smoke-extract.ts
process.loadEnvFile(".env.local");
import { extractFields } from "../src/lib/extraction/extract-fields";
import { IPO_FIELDS } from "../src/lib/extraction/field-specs";

// Two short pages written for this smoke test from Tonbo's publicly reported offer terms.
// Page 2 deliberately omits the lot size so the "missing field" path is exercised.
const pages = [
  {
    page: 1,
    text: `TONBO IMAGING INDIA LIMITED
INITIAL PUBLIC OFFERING OF EQUITY SHARES OF FACE VALUE OF ₹ 2 EACH.
THE OFFER IS AN OFFER FOR SALE OF EQUITY SHARES AGGREGATING UP TO ₹ 852.18 CRORE BY THE SELLING SHAREHOLDERS.
BOOK RUNNING LEAD MANAGERS: JM FINANCIAL LIMITED, IIFL CAPITAL SERVICES LIMITED`,
  },
  { page: 2, text: `PRICE BAND: ₹ 665 TO ₹ 700 PER EQUITY SHARE OF FACE VALUE OF ₹ 2 EACH.` },
];

const want = ["issue_size_cr", "price_band_low", "price_band_high", "lot_size"];
const specs = IPO_FIELDS.filter((f) => want.includes(f.key));

async function main() {
  const r = await extractFields(pages, "smoke-sample.txt", specs, { maxTokens: 2000 });
  for (const rec of r.records) console.log(`${rec.validationStatus.padEnd(11)} ${rec.fieldName} = ${rec.value} (${rec.pageOrSection})`);
  console.log("exceptions:", r.exceptions.map((e) => `${e.severity}: ${e.description}`));
  console.log(`this call: $${r.costUsd.toFixed(5)}   total spent: $${r.spentUsd.toFixed(5)}`);
}
main().catch((e) => {
  console.error(e instanceof Error ? `${e.constructor.name}: ${e.message}` : e);
  process.exit(1);
});
