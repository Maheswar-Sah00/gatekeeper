// The model proposes a value + page + verbatim quote. Code decides whether to believe it:
// the quote must really be on that page, and the value must really be in the quote.
// Anything that fails becomes "flagged" and an exception the reviewer must resolve.
import type { ExtractedFieldRecord, ValidationStatus } from "../calc-engine/types";

export interface SourcePage {
  page: number;
  text: string;
}

export interface ProposedField {
  key: string;
  found: boolean;
  value: string | null;
  numeric_value: number | null;
  period: string | null;
  page: number | null;
  quote: string | null;
  confidence: number;
}

export type CitationCheck = "verified" | "page_corrected" | "not_found_in_document" | "quote_not_on_page" | "value_not_in_quote" | "low_confidence";

/** If the quote is not on the cited page but is on exactly one other page, return that page. */
export function locateQuote(pages: SourcePage[], quote: string): number | null {
  const q = norm(quote);
  const hits = pages.filter((p) => norm(p.text).includes(q));
  return hits.length === 1 ? hits[0]!.page : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** Digits-only form so "1,23,456.70", "123456.7" and "₹ 1,23,456.70" compare equal. */
function numberForms(n: number): string[] {
  const forms = new Set<string>();
  for (const d of [0, 1, 2]) {
    const fixed = n.toFixed(d);
    forms.add(fixed);
    forms.add(fixed.replace(/\.0+$/, ""));
  }
  return [...forms];
}

/** Numbers in a quote; accounting brackets "(177.37)" are read as negatives. */
function quoteNumbers(quote: string): string[] {
  return (quote.match(/\(\s*\d[\d,]*(?:\.\d+)?\s*\)|-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((m) =>
    m.startsWith("(") ? "-" + m.replace(/[()\s,]/g, "") : m.replace(/,/g, "")
  );
}

const STOP = new Set(["and", "the", "of", "to", "by", "for", "a", "an", "in", "on", "term", "long", "short"]);
function textGrounded(value: string, pageText: string): boolean {
  const page = ` ${norm(pageText).replace(/[^a-z0-9+\-]+/g, " ")} `;
  const words = norm(value).replace(/[^a-z0-9+\-]+/g, " ").split(" ").filter((w) => w.length > 1 && !STOP.has(w));
  return words.length > 0 && words.every((w) => page.includes(` ${w} `));
}

export function checkCitation(pages: SourcePage[], f: ProposedField, minConfidence = 0.6): CitationCheck {
  if (!f.found || f.page === null || !f.quote) return "not_found_in_document";
  let page = pages.find((p) => p.page === f.page);
  let corrected = false;
  if (!page || !norm(page.text).includes(norm(f.quote))) {
    const actual = locateQuote(pages, f.quote);
    if (actual === null) return "quote_not_on_page";
    page = pages.find((p) => p.page === actual)!;
    corrected = true;
  }
  const result = checkValue(page, f, minConfidence);
  return result === "verified" && corrected ? "page_corrected" : result;
}

function checkValue(page: SourcePage, f: ProposedField, minConfidence: number): CitationCheck {
  if (!f.quote) return "not_found_in_document";
  if (f.numeric_value !== null) {
    const inQuote = quoteNumbers(f.quote);
    const ok = numberForms(f.numeric_value).some((form) => inQuote.some((q) => q === form || Number(q) === Number(form)));
    if (!ok) return "value_not_in_quote";
  } else if (f.value && !norm(f.quote).includes(norm(f.value)) && !textGrounded(f.value, page.text)) {
    // text values: every word of the value must appear on the cited page (lists and dates span lines);
    // a paraphrase or inference ("OFS", "none pledged") is routed to the reviewer, never accepted
    return "value_not_in_quote";
  }
  if (f.confidence < minConfidence) return "low_confidence";
  return "verified";
}

export function toRecord(
  f: ProposedField,
  check: CitationCheck,
  meta: { label: string; unit: string | null; sourceFile: string; correctedPage?: number | null }
): ExtractedFieldRecord {
  const status: ValidationStatus =
    check === "verified" || check === "page_corrected" ? "verified" : check === "not_found_in_document" ? "unavailable" : "flagged";
  const page =
    check === "page_corrected" && meta.correctedPage ? `p.${meta.correctedPage} (model cited p.${f.page}; corrected by code)` : f.page !== null ? `p.${f.page}` : "—";
  return {
    fieldName: meta.label,
    value: check === "not_found_in_document" ? null : (f.numeric_value ?? f.value),
    unit: meta.unit,
    period: f.period,
    sourceFile: meta.sourceFile,
    pageOrSection: page,
    confidence: f.confidence,
    validationStatus: status,
  };
}
