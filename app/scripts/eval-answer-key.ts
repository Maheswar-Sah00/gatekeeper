// Score every saved extraction run against the hand-checked answer key. $0 (no model call).
// "Model alone" = the model's raw answers taken as-is. "With Gatekeeper" = only what code verified goes into
// the note; everything else goes to the reviewer. Posts scores to Langfuse when configured.
// Run: npx tsx scripts/eval-answer-key.ts
process.loadEnvFile(".env.local");
import fs from "node:fs";
import path from "node:path";
import type { ProposedField, CitationCheck } from "../src/lib/extraction/verify-citation";
import { postScores } from "../src/lib/llm/trace";

type KeyField = { value?: string | number; absent?: boolean; match?: string; pages?: number[] };
const root = path.resolve(__dirname, "../..");
const key = JSON.parse(fs.readFileSync(path.join(root, "data/answer-key/Tonbo_RHP.answer-key.json"), "utf8")).fields as Record<string, KeyField>;

function valueCorrect(k: KeyField, p: ProposedField): boolean {
  if (k.absent) return !p.found;
  if (!p.found) return false;
  const got = p.numeric_value ?? p.value;
  if (typeof k.value === "number") return Number(String(got).replace(/,/g, "")) === k.value;
  const g = String(got ?? "").toLowerCase();
  if (k.match?.startsWith("text:")) {
    return k.match.slice(5).split("|").some((alt) => alt.split("&").every((t) => g.includes(t.trim())));
  }
  return g === String(k.value).toLowerCase();
}

const runs = ["Tonbo_RHP.extraction.run1.json", "Tonbo_RHP.extraction.run2.json", "Tonbo_RHP.extraction.json"]
  .map((f) => path.join(root, "data/processed", f))
  .filter((f) => fs.existsSync(f));

async function main() {
  const rows: string[] = [];
  for (const file of runs) {
    const x = JSON.parse(fs.readFileSync(file, "utf8")) as { proposals: ProposedField[]; checks: Record<string, CitationCheck> };
    let scored = 0, correct = 0, citedWrongPage = 0, wrongInNoteAlone = 0, wrongInNoteGk = 0, toReviewer = 0, missedFindable = 0;
    for (const [k, kf] of Object.entries(key)) {
      const p = x.proposals.find((q) => q.key === k);
      if (!p) continue; // field did not exist in that run
      scored++;
      const ok = valueCorrect(kf, p);
      if (ok) correct++;
      if (!kf.absent && !p.found) missedFindable++;
      const badPage = p.found && kf.pages && p.page !== null && !kf.pages.includes(p.page);
      if (badPage) citedWrongPage++;
      // model alone: every found answer goes into the note as cited
      if (p.found && (!ok || badPage)) wrongInNoteAlone++;
      // with Gatekeeper: only verified/page-corrected answers go in, with the corrected page
      const c = x.checks[k];
      const accepted = c === "verified" || c === "page_corrected";
      if (accepted && !ok) wrongInNoteGk++;
      if (!accepted && p.found) toReviewer++;
    }
    const name = path.basename(file);
    rows.push(
      `${name}: ${correct}/${scored} correct (${((100 * correct) / scored).toFixed(1)}%), missed ${missedFindable} findable; ` +
        `model alone would put ${wrongInNoteAlone} wrong value/page into the note (${citedWrongPage} wrong pages); ` +
        `with Gatekeeper: ${wrongInNoteGk} wrong in note, ${toReviewer} sent to reviewer`
    );
    if (name === "Tonbo_RHP.extraction.json") {
      await postScores([
        { name: "field_accuracy_pct", value: (100 * correct) / scored, comment: name },
        { name: "wrong_in_note_model_alone", value: wrongInNoteAlone, comment: name },
        { name: "wrong_in_note_with_gatekeeper", value: wrongInNoteGk, comment: name },
      ]);
    }
  }
  console.log(rows.join("\n"));
}
main();
