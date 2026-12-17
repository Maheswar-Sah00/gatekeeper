import { describe, expect, it } from "vitest";
import { scoreRun } from "./eval-answer-key";
import type { ExtractedFieldRecord } from "../calc-engine/types";
import type { ProposedField } from "./verify-citation";

const key = { a: { value: 300, pages: [12] } };
const source = { fileName: "issuer.pdf", pages: [{ page: 12, text: "Sales   300" }, { page: 7, text: "Sales 300" }] };
const specs = [{ key: "a", label: "Sales", unit: "million" }];
const proposal: ProposedField = {
  key: "a", found: true, numeric_value: 300, value: "300", period: null, confidence: 1, page: 7, quote: "Sales 300",
};
const record: ExtractedFieldRecord = {
  fieldName: "Sales", value: 300, period: null, confidence: 1, unit: "million", validationStatus: "verified",
  sourceFile: source.fileName, pageOrSection: "p.12 (model cited p.7; corrected by code)",
};
const score = (r: Partial<ExtractedFieldRecord> = {}, p: Partial<ProposedField> = {}) =>
  scoreRun(key, { proposals: [{ ...proposal, ...p }], records: [{ ...record, ...r }], checks: { a: "page_corrected" } }, source, specs);

describe("offline answer-key evaluation", () => {
  it("compares the stored corrected page independently of the raw page", () => {
    expect(score()).toMatchObject({ rawPageMismatches: 1, acceptedPageMismatches: 0, supported: 1 });
    expect(score({ pageOrSection: "p.7 (model cited p.12; corrected by code)" }, { page: 12 }))
      .toMatchObject({ rawPageMismatches: 0, acceptedPageMismatches: 1, supported: 0 });
  });
  it("rejects missing pages, unsupported quotes, wrong stored values, wrong files and units", () => {
    expect(score({ pageOrSection: "—" }, { page: null })).toMatchObject({ rawPageMismatches: 1, supported: 0 });
    expect(score({}, { quote: "Sales 3000" }).supported).toBe(0);
    expect(score({ value: 3 }).supported).toBe(0);
    expect(score({ sourceFile: "other.pdf" }).supported).toBe(0);
    expect(score({ unit: "billion" }).supported).toBe(0);
  });
  it("keeps missing fields in the denominator and separates explicit abstentions", () => {
    const run = { proposals: [{ ...proposal, key: "b", found: false, numeric_value: null, value: null }], records: [], checks: {} };
    expect(scoreRun({ ...key, b: { absent: true }, c: { absent: true } }, run, source, specs))
      .toMatchObject({ total: 3, proposed: 1, matched: 0, findable: 1, correctAbstentions: 1, expectedAbsent: 2 });
  });
  it("excludes flagged fields from checked coverage while retaining value scores", () => {
    expect(score({ validationStatus: "flagged" })).toMatchObject({ matched: 1, supported: 0, referred: 1 });
  });
  it("uses field labels rather than positional joins and exposes unscored records", () => {
    const run = { records: [{ ...record, fieldName: "extra" }, record], proposals: [proposal], checks: { a: "page_corrected" as const } };
    expect(scoreRun(key, run, source, specs)).toMatchObject({ supported: 1, unscoredRecords: ["extra"] });
  });
});
