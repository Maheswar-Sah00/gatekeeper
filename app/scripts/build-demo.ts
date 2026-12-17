// Builds the assets for the static public demo (GitHub Pages): the starting case, every cited RHP page as an
// image with its highlight boxes, with downloads generated on demand from reviewer state.
// $0, no model calls. Run: npx tsx scripts/build-demo.ts
import fs from "node:fs";
import path from "node:path";
import type { CaseState } from "../src/lib/case/case";
import { pageView } from "../src/lib/ingestion/page-highlight";

const OUT = path.resolve(__dirname, "../public/demo");
const DATA = path.resolve(__dirname, "../../data");
for (const d of ["source", "pages", "files"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const start = JSON.parse(fs.readFileSync(path.join(DATA, "processed/case-state.json"), "utf8")) as CaseState;
if (start.approval || start.exceptions.some((e) => e.resolved)) throw new Error("case-state.json is not fresh: reset the case first");
fs.writeFileSync(path.join(OUT, "case.json"), JSON.stringify(start));

async function pages() {
  const pdf = path.join(DATA, "raw", start.sourceFile);
  const done = new Set<number>();
  for (const f of start.fields) {
    const m = /^p\.(\d+)/.exec(f.record.pageOrSection ?? "");
    if (!m) continue;
    const page = Number(m[1]);
    const v = await pageView(pdf, page, f.quote ?? "", f.record.value === null ? null : String(f.record.value), 1.5, true);
    if (!done.has(page)) { fs.writeFileSync(path.join(OUT, "pages", `p${page}.jpg`), v.png); done.add(page); }
    fs.writeFileSync(path.join(OUT, "source", `${f.key}.json`), JSON.stringify({ key: f.key, field: f.record.fieldName, page, quote: f.quote, matched: v.matched, boxes: v.boxes }));
  }
  console.log(`${done.size} pages rendered`);
}

pages().catch(error=>{console.error(error);process.exitCode=1;});