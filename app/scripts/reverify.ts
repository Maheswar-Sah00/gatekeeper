// Re-run the deterministic citation check on saved model proposals and compare runs. No API call, $0.
// Run: npx tsx scripts/reverify.ts
import fs from "node:fs";
import path from "node:path";
import { assemble } from "../src/lib/extraction/extract-fields";
import { IPO_FIELDS } from "../src/lib/extraction/field-specs";
import type { IngestedDocument } from "../src/lib/ingestion/pdf-pages";
import type { ProposedField } from "../src/lib/extraction/verify-citation";

const dir = path.resolve(__dirname, "../../data/processed");
const doc = JSON.parse(fs.readFileSync(path.join(dir, "Tonbo_RHP.pages.json"), "utf8")) as IngestedDocument;

function reverify(file: string) {
  const prev = JSON.parse(fs.readFileSync(file, "utf8"));
  const r = assemble(IPO_FIELDS, prev.proposals, doc.pages, doc.fileName);
  fs.writeFileSync(file, JSON.stringify({ ...prev, ...r }, null, 1));
  return { r, proposals: prev.proposals as ProposedField[] };
}

const runs = ["Tonbo_RHP.extraction.run1.json", "Tonbo_RHP.extraction.json"].map((f) => path.join(dir, f)).filter(fs.existsSync).map(reverify);
runs.forEach(({ r }, i) => {
  const counts = Object.values(r.checks).reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {});
  console.log(`run ${i + 1}:`, counts);
});

if (runs.length === 2) {
  let same = 0, diff = 0;
  for (const spec of IPO_FIELDS) {
    const a = runs[0]!.proposals.find((p) => p.key === spec.key);
    const b = runs[1]!.proposals.find((p) => p.key === spec.key);
    if (!a || !b || !a.found || !b.found) continue;
    const va = a.numeric_value ?? a.value, vb = b.numeric_value ?? b.value;
    if (String(va) === String(vb)) same++;
    else { diff++; console.log(`  differs: ${spec.label}: run1=${va} | run2=${vb}`); }
  }
  console.log(`run-to-run: ${same} identical, ${diff} differ (fields found in both runs)`);
  const wrongPage = runs.flatMap(({ r }) => Object.values(r.checks)).filter((c) => c === "page_corrected").length;
  console.log(`citations whose page the model got wrong and code corrected, across both runs: ${wrongPage}`);
}
