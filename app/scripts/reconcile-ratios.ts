// Numerical-accuracy check: recompute ratios from extracted inputs and compare with the ratios the RHP itself
// prints. Where the definitions differ, say so instead of forcing a match. $0. Run: npx tsx scripts/reconcile-ratios.ts
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(__dirname, "../../data/processed");
const x = JSON.parse(fs.readFileSync(path.join(dir, "Tonbo_RHP.extraction.json"), "utf8")) as { proposals: { key: string; numeric_value: number | null }[] };
const v = (k: string) => {
  const n = x.proposals.find((p) => p.key === k)?.numeric_value;
  if (n === null || n === undefined) throw new Error(`missing ${k}`);
  return n;
};
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

// Printed values, read from the RHP text (PDF page in brackets). Inputs the extraction does not cover are
// quoted from the same pages and labelled.
const rows = [
  { metric: "EBITDA margin FY26 (%)", ours: round((v("ebitda_fy_latest_mn") / v("revenue_fy_latest_mn")) * 100), rhp: 28.85, src: "p.151, p.432", def: "same: EBITDA / revenue from operations" },
  { metric: "Revenue growth FY26 vs FY25 (%)", ours: round(((v("revenue_fy_latest_mn") - v("revenue_fy_prior_mn")) / v("revenue_fy_prior_mn")) * 100), rhp: -22.69, src: "p.437", def: "same" },
  { metric: "Issue size at ₹700 cap (₹ cr)", ours: round((v("ofs_shares") * 700) / 1e7), rhp: 852.18, src: "public announcement (cap from price-band advert)", def: "same: OFS shares × cap" },
  { metric: "PAT margin FY26 (%)", ours: round((v("pat_fy_latest_mn") / 3699.39) * 100), rhp: 13.75, src: "p.432 (total income ₹3,699.39m quoted from p.432)", def: "same: PAT / total income" },
  { metric: "ROE FY26 (%)", ours: round((v("pat_fy_latest_mn") / v("net_worth_mn")) * 100), rhp: 9.75, src: "p.151", def: "DIFFERS: ours = PAT / closing equity; RHP = PAT / average equity ((5,531.59 + 4,901.38) / 2 → 9.75%)" },
  { metric: "Debt to equity FY26 (x)", ours: round(v("total_borrowings_mn") / v("net_worth_mn")), rhp: 0.14, src: "p.397 definition, net debt ₹774.31m p.432", def: "DIFFERS: ours = gross borrowings / equity; RHP = net debt / equity (774.31 / 5,531.59 = 0.14)" },
];

let same = 0, defDiff = 0, wrong = 0;
for (const r of rows) {
  const match = Math.abs(r.ours - r.rhp) < 0.006;
  const status = match ? "MATCH" : r.def.startsWith("DIFFERS") ? "DEFINITION" : "MISMATCH";
  if (status === "MATCH") same++; else if (status === "DEFINITION") defDiff++; else wrong++;
  console.log(`${status.padEnd(10)} ${r.metric.padEnd(34)} ours ${String(r.ours).padEnd(8)} RHP ${String(r.rhp).padEnd(8)} ${r.src} · ${r.def}`);
}
console.log(`\n${same} match exactly, ${defDiff} differ only by definition (flagged for the IC), ${wrong} unexplained mismatches`);
fs.writeFileSync(path.join(dir, "ratio-reconciliation.json"), JSON.stringify({ rows, same, defDiff, wrong }, null, 1));
