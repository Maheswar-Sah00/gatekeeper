import { describe, expect, it } from "vitest";
import { extractAnchor } from "./anchor";

const issuer = "Example Company Limited";
const intro = 'Offer of shares (the “Equity Shares”) of ' + issuer + " (the “Company”) with Other Company Limited finalized the allocation of 1,000 Equity Shares in aggregate, to Anchor Investors at the Anchor Investor Allocation Price of ₹100.50/- per Equity Share";
const head = "Name of the Anchor Investor No. of Equity Shares allocated % of Anchor Investor Portion Total Amount Allocated at the Anchor Investor Allocation Price (₹)";
const first = "1. ALPHA FUND\nSERIES II 600 60.00% 100.50 60,300.00";
const last = "2. BETA TRUST 400 40.00% 100.50 40,200.00";
const total = "TOTAL 1,000 100.00% 1,00,500.00";
const note = "Out of the total allocation of 1,000 Equity Shares to the Anchor Investors, 600 Equity Shares (i.e. 60.00% of the total allocation to Anchor Investors) were allocated to 1 domestic Mutual Funds.";
const pages = [
  { page: 1, text: [intro, head, first].join("\n") },
  { page: 2, text: [head, last, total, note, "Name of the Mutual Fund scheme", first].join("\n") },
];
const changed = (from: string, to: string) => pages.map(p => ({ ...p, text: p.text.replace(from, to) }));

describe("anchor letter allocation reconciliation", () => {
  it("keeps PDF pages and primary rows without recounting scheme annexures", () => {
    expect(extractAnchor(pages, issuer)).toEqual({
      totalShares: 1000, price: 100.5, mutualFundShares: 600,
      rows: [{ name: "ALPHA FUND SERIES II", shares: 600, page: 1 }, { name: "BETA TRUST", shares: 400, page: 2 }],
    });
  });
  it("allows bare serial numbers, integer prices and an unlabelled subtotal", () => {
    const text = [
      intro.replace("100.50", "100"), head.replace("the Anchor", "Anchor"),
      "1 ALPHA FUND 600 60% 100 60,000",
      "2 BETA FUND 400 40% 100 40,000",
      "1,000 1,00,000",
    ].join("\n");
    const book = extractAnchor([{ page: 1, text }], issuer);
    expect(book.rows).toHaveLength(2);
    expect(book.investorCount).toBeUndefined();
    expect(book.mutualFundShares).toBeUndefined();
  });
  it.each([
    ["2. BETA", "3. BETA"],
    ["BETA TRUST", "ALPHA FUND SERIES II"],
    ["40.00%", "39.99%"],
    ["40,200.00", "40,200.01"],
    ["40.00% 100.50", "40.00% 100.49"],
    ["1,00,500.00", "1,00,501.00"],
    ["1,00,500.00", "10,05,00.00"],
    ["600 Equity Shares", "601 Equity Shares"],
    [last, ""],
    [total, ""],
  ])("rejects unsupported or inconsistent evidence: %s", (from, to) => {
    expect(() => extractAnchor(changed(from, to), issuer)).toThrow();
  });
  it("rejects mismatched issuers and missing text layers", () => {
    expect(() => extractAnchor(pages, "Other Company Limited")).toThrow(/issuer/);
    expect(() => extractAnchor([], issuer)).toThrow();
  });
});
