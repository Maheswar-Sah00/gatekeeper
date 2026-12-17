import { describe, it, expect } from "vitest";
import { checkCitation, type ProposedField } from "./verify-citation";
import { assemble } from "./extract-fields";
import type { FieldSpec } from "./field-specs";

const pages = [
  { page: 3, text: "Offer for sale of up to 1,21,74,000 Equity Shares\naggregating up to ₹ 852.18 crore. Price Band: ₹665 to ₹700 per Equity Share." },
  { page: 9, text: "BOOK RUNNING LEAD MANAGERS: JM Financial Limited and IIFL Capital Services Limited" },
];
const base: ProposedField = { key: "x", found: true, value: null, numeric_value: null, period: "IPO", page: 3, quote: null, confidence: 0.95 };

describe("checkCitation — code decides whether to believe the model", () => {
  it("verifies a quote that is on the page and contains the number (ignoring whitespace/commas)", () => {
    expect(checkCitation(pages, { ...base, numeric_value: 852.18, quote: "aggregating up to ₹ 852.18  crore" })).toBe("verified");
    expect(checkCitation(pages, { ...base, numeric_value: 12174000, quote: "up to 1,21,74,000 Equity Shares" })).toBe("verified");
  });

  it("corrects a wrong page number when the exact quote is on exactly one other page", () => {
    expect(checkCitation(pages, { ...base, page: 9, numeric_value: 852.18, quote: "aggregating up to ₹ 852.18 crore" })).toBe("page_corrected");
  });

  it("reads accounting brackets as a negative number", () => {
    const pg = [{ page: 5, text: "Restated profit for the year (I) (177.37) 508.80 727.57" }];
    expect(checkCitation(pg, { ...base, page: 5, numeric_value: -177.37, quote: "Restated profit for the year (I) (177.37) 508.80" })).toBe("verified");
    expect(checkCitation(pg, { ...base, page: 5, numeric_value: 177.37, quote: "Restated profit for the year (I) (177.37) 508.80" })).toBe("value_not_in_quote");
  });

  it("flags a quote that is not on the cited page (wrong page or invented text)", () => {
    expect(checkCitation(pages, { ...base, numeric_value: 900, quote: "aggregating up to ₹ 900 crore" })).toBe("quote_not_on_page");
  });

  it("flags a real quote paired with a number that is not in it", () => {
    expect(checkCitation(pages, { ...base, numeric_value: 700, quote: "Price Band: ₹665" })).toBe("value_not_in_quote");
  });

  it("checks text values verbatim and treats missing fields as not found", () => {
    expect(checkCitation(pages, { ...base, page: 9, value: "JM Financial Limited", quote: "JM Financial Limited and IIFL Capital Services Limited" })).toBe("verified");
    expect(checkCitation(pages, { ...base, found: false, page: null })).toBe("not_found_in_document");
  });

  it("accepts a text value whose every word is on the cited page, but routes paraphrases to the reviewer", () => {
    expect(checkCitation(pages, { ...base, page: 9, value: "JM Financial Limited; IIFL Capital Services Limited", quote: "IIFL Capital Services Limited" })).toBe("verified");
    expect(checkCitation(pages, { ...base, page: 3, value: "OFS", quote: "Offer for sale of up to" })).toBe("value_not_in_quote");
  });

  it("flags low confidence even when the citation checks out", () => {
    expect(checkCitation(pages, { ...base, numeric_value: 665, quote: "Price Band: ₹665 to ₹700", confidence: 0.4 })).toBe("low_confidence");
  });
});

describe("assemble — failed checks become exceptions that block the gate", () => {
  const specs: FieldSpec[] = [
    { key: "issue_size_cr", label: "Total issue size", unit: "₹ crore", critical: true, hint: "", find: /x/ },
    { key: "price_band_high", label: "Price band — cap", unit: "₹/share", critical: true, hint: "", find: /x/ },
    { key: "lot_size", label: "Minimum bid lot", unit: "shares", critical: false, hint: "", find: /x/ },
  ];
  it("produces verified records, a critical exception for a misread, and a non-critical one for a missing field", () => {
    const out = assemble(
      specs,
      [
        { ...base, key: "issue_size_cr", numeric_value: 852.18, quote: "aggregating up to ₹ 852.18 crore" },
        { ...base, key: "price_band_high", numeric_value: 750, quote: "₹665 to ₹700 per Equity Share" },
      ],
      pages,
      "Tonbo_RHP.pdf"
    );
    expect(out.records.map((r) => r.validationStatus)).toEqual(["verified", "flagged", "unavailable"]);
    expect(out.records[0]!.pageOrSection).toBe("p.3");
    expect(out.records[2]!.value).toBeNull();
    expect(out.exceptions.map((e) => [e.relatedField, e.severity])).toEqual([
      ["Price band — cap", "critical"],
      ["Minimum bid lot", "non_critical"],
    ]);
  });
});

it("does not validate a rounded near miss against a different printed amount",()=>{
  expect(checkCitation(pages,{...base,quote:"Price Band: ₹665",numeric_value:665.32})).toBe("value_not_in_quote");
});
