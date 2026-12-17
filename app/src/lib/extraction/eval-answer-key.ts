// Offline scoring, independent of any provider, environment secrets or telemetry.
import type { ExtractedFieldRecord } from "../calc-engine/types";
import type { ProposedField, CitationCheck, SourcePage } from "./verify-citation";
import type { FieldSpec } from "./field-specs";

type Expected = { value?: string | number; absent?: boolean; match?: string; pages?: number[] };
type Run = { proposals: ProposedField[]; records: ExtractedFieldRecord[]; checks: Record<string, CitationCheck> };
const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—−]/g, "-").replace(/\s+/g, " ").trim();

function matches(k: Expected, actual: string | number | null): boolean {
  if (actual === null || String(actual).trim() === "" || k.absent) return false;
  if (typeof k.value === "number") return Number(String(actual).replace(/,/g, "")) === k.value;
  const value = norm(String(actual));
  if (!k.match?.startsWith("text:")) return value === norm(String(k.value));
  return k.match.slice(5).split("|").some(alt => alt.split("&").every(term => {
    const token = norm(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|[^a-z0-9])" + token + "(?![a-z0-9])").test(value);
  }));
}

export function scoreRun(
  key: Record<string, Expected>, run: Run, source: { pages: SourcePage[]; fileName: string },
  specs: Pick<FieldSpec, "key" | "label" | "unit">[]
) {
  const pages = new Map(source.pages.map(page => [page.page, norm(page.text)]));
  const details = Object.entries(key).map(([field, expected]) => {
    const spec = specs.find(s => s.key === field);
    const proposals = run.proposals.filter(p => p.key === field);
    const records = run.records.filter(r => r.fieldName === spec?.label);
    const p = proposals.length === 1 ? proposals[0] : undefined;
    const r = records.length === 1 ? records[0] : undefined;
    const absent = !!expected.absent;
    const valueMatch = !!p && (absent ? !p.found && p.value === null && p.numeric_value === null
      : p.found && matches(expected, p.numeric_value ?? p.value));
    const accepted = records.some(item => item.validationStatus === "verified");
    // The second page number in a corrected locator is the original proposal.
    const finalPage = Number(r?.pageOrSection.match(/^p\.\s*(\d+)(?=\s|$)/i)?.[1]) || null;
    const rawPageMatch = !!p?.found && p.page !== null && !!expected.pages?.includes(p.page);
    const finalPageMatch = finalPage !== null && !!expected.pages?.includes(finalPage);
    const issues: string[] = [];
    if (accepted) {
      if (!r || !matches(expected, r.value)) issues.push("record value");
      if (!r || r.unit !== spec?.unit) issues.push("unit");
      if (r?.sourceFile !== source.fileName) issues.push("source file");
      if (!finalPageMatch) issues.push("page outside answer key");
      const quote = norm(p?.quote ?? "");
      if (!quote || !finalPage || !pages.get(finalPage)?.includes(quote)) issues.push("quote missing on final page");
      if (!p?.found || !valueMatch || !["verified", "page_corrected"].includes(run.checks[field] ?? "")) issues.push("proposal or check mismatch");
    }
    return {
      field, absent, valueMatch, accepted, issues, rawPage: p?.page ?? null, finalPage,
      omitted: !p, found: !!p?.found, rawPageMatch, finalPageMatch,
      duplicated: proposals.length > 1 || records.length > 1,
    };
  });
  const findable = details.filter(x => !x.absent);
  const accepted = details.filter(x => x.accepted);
  return {
    total: details.length, proposed: details.filter(x => !x.omitted).length,
    findable: findable.length, matched: findable.filter(x => x.valueMatch).length,
    expectedAbsent: details.length - findable.length,
    correctAbstentions: details.filter(x => x.absent && x.valueMatch).length,
    found: details.filter(x => x.found).length,
    rawPageMismatches: details.filter(x => x.found && !x.rawPageMatch).length,
    accepted: accepted.length, acceptedPageMismatches: accepted.filter(x => !x.finalPageMatch).length,
    supported: accepted.filter(x => x.issues.length === 0).length,
    referred: details.filter(x => x.found && !x.accepted).length,
    unscoredProposals: run.proposals.filter(p => !Object.hasOwn(key, p.key)).map(p => p.key),
    unscoredRecords: run.records.filter(r => !specs.some(s => s.label === r.fieldName && Object.hasOwn(key, s.key))).map(r => r.fieldName),
    details,
  };
}
