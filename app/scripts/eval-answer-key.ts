// Run from app with Node 22.18+ or tsx. No environment file or model access.
import fs from "node:fs";
import path from "node:path";
import { scoreRun } from "../src/lib/extraction/eval-answer-key.ts";
import { IPO_FIELDS } from "../src/lib/extraction/field-specs.ts";

const data = path.resolve(process.cwd(), "../data");
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(data, file), "utf8"));
const key = read("answer-key/Tonbo_RHP.answer-key.json");
const source = read("processed/Tonbo_RHP.pages.json");
if (!source.sha256 || !key.document.includes(source.sha256.slice(0, 12))) throw new Error("Answer key and page set do not match");
const runs = ["run1.", "run2.", ""].map(s => "Tonbo_RHP.extraction." + s + "json");
const results = runs.map(file => {
  const run = read("processed/" + file);
  if (run.sha256 !== source.sha256) throw new Error(file + " has a different document hash");
  return { file, ...scoreRun(key.fields, run, source, IPO_FIELDS) };
});
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ document: key.document, sha256: source.sha256, results }, null, 2));
} else {
  console.log("Tonbo RHP · extraction records only · one builder-labelled key · PDF page numbering");
  console.table(results.map(r => ({
    file: r.file,
    proposals: r.proposed + "/" + r.total,
    values: r.matched + "/" + r.findable,
    absent: r.correctAbstentions + "/" + r.expectedAbsent,
    rawPageGaps: r.rawPageMismatches + "/" + r.found,
    acceptedPageGaps: r.acceptedPageMismatches + "/" + r.accepted,
    checkedCoverage: r.supported + "/" + r.findable,
    referredFound: r.referred,
  })));
  for (const r of results) {
    console.log(r.file);
    for (const x of r.details) {
      const flags = [...x.issues];
      if (x.duplicated) flags.push("duplicate");
      if (x.omitted) flags.push("no unique proposal");
      else if (!x.valueMatch) flags.push("value or absence mismatch");
      if (x.found && !x.accepted) flags.push("review");
      if (x.found && !x.rawPageMatch) flags.push("raw page outside key");
      if (flags.length) console.log(" ", x.field, flags.join(", "), "[raw", x.rawPage, "final", x.finalPage, "]");
    }
    if (r.unscoredProposals.length || r.unscoredRecords.length) console.log("Unscored", r.unscoredProposals, r.unscoredRecords);
  }
  console.log("Page gaps require review. A valid alternate page may be absent from the key. Use --json for all fields.");
}
