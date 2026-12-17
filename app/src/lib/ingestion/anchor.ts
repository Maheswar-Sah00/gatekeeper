import type { SourcePage } from "../extraction/verify-citation";

export interface AnchorBook {
  totalShares: number;
  price: number;
  rows: { name: string; shares: number; page: number }[];
  mutualFundShares?: number;
  investorCount?: number;
}

const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function integer(s: string): number {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(s))
    throw new Error("Invalid digit grouping in anchor table.");
  const n = Number(s.replaceAll(",", ""));
  if (n < 1 || !Number.isSafeInteger(n)) throw new Error("Invalid anchor number.");
  return n;
}

function paise(s: string): number {
  const [rupees, fraction = ""] = s.split(".");
  const value = (rupees === "0" ? 0 : integer(rupees!)) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Invalid anchor cash amount.");
  return value;
}

// Supported text layer: serial, wrapped scheme name, shares, percent, price and amount.
// Require the primary table footer, even when the issuer omits its "TOTAL" caption.
// Reject an unfamiliar layout rather than returning a plausible partial allocation.
export function extractAnchor(pages: SourcePage[], issuer: string): AnchorBook {
  const first = compact(pages[0]?.text ?? "");
  // The covering letter also names book runners and exchanges. Match only
  // the issuer identified as the Company in its offering subject.
  const subject = first.match(/equity shares["”']?\s*\)\s+of\s+(.{2,240}?)\s*\(the\s+["“']?company\b/i);
  if (!subject || key(issuer).length < 4 || key(subject[1]!) !== key(issuer))
    throw new Error("Anchor letter issuer mismatch.");
  const intro = first.match(/allocation of ([\d,]+) Equity Shares in aggregate,? to Anchor Investors at the Anchor Investor Allocation Price of ₹\s*([\d,]+(?:\.\d{1,2})?)(?!\d|\.\d)/i);
  if (!intro) throw new Error("Missing anchor allocation declaration or price. Check scan quality.");
  const totalShares = integer(intro[1]!);
  const pricePaise = paise(intro[2]!);
  if (!Number.isSafeInteger(totalShares * pricePaise)) throw new Error("Anchor total outside supported precision.");
  const rows: AnchorBook["rows"] = [];
  const names = new Set<string>();
  let footer = false;
  for (const page of pages) {
    const header = /name of (?:the )?anchor investor\s+no\.\s*of equity shares allocated/i;
    const text = compact(page.text);
    if (!header.test(text)) throw new Error("Missing primary anchor table header on page " + page.page);
    const body = text.split(header)[1]!.replace(/^.*?total amount allocated[^₹]{0,100}₹\s*\)\s*/i, "");
    const row = /^(\d+)\.?\s+(.{1,320}?)\s+([\d,]+)\s+(\d+(?:\.\d{1,2})?)\s*%\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)(?=\s|$)/;
    let rest = body;
    while (rest) {
      const total = rest.match(/^(?:total\s+)?([\d,]+)\s+(?:100(?:\.0+)?\s*%\s+)?([\d,]+(?:\.\d{1,2})?)(?=\s|$)/i);
      if (total && integer(total[1]!) === totalShares) {
        if (paise(total[2]!) !== totalShares * pricePaise) throw new Error("Anchor total amount mismatch.");
        footer = true;
        break;
      }
      const m = rest.match(row);
      if (!m || Number(m[1]) !== rows.length + 1) throw new Error("Invalid anchor row sequence on page " + page.page);
      const name = m[2]!, shares = integer(m[3]!);
      if (!/[a-z]/i.test(name) || names.has(key(name))) throw new Error("Missing or duplicate allocation name.");
      if (shares > totalShares || Math.abs(shares / totalShares * 100 - Number(m[4])) > 0.00500001)
        throw new Error("Allocation percentage mismatch on row " + m[1]);
      if (paise(m[5]!) !== pricePaise || paise(m[6]!) !== shares * pricePaise)
        throw new Error("Allocation price or amount mismatch on row " + m[1]);
      rows.push({ name, shares, page: page.page });
      names.add(key(name));
      rest = rest.slice(m[0].length).trim();
    }
    if (footer) break; // Mutual fund and insurance annexures repeat existing allocations.
  }
  if (!footer || rows.reduce((n, r) => n + r.shares, 0) !== totalShares)
    throw new Error("Primary allocation rows and disclosed total do not reconcile.");

  const book: AnchorBook = { totalShares, price: pricePaise / 100, rows };
  const notes = compact(pages.map(p => p.text).join(" "));
  const funds = notes.match(/out of the total allocation of ([\d,]+) equity shares to the anchor investors\s*,\s*([\d,]+) equity shares \(i\.e\.\s*,?\s*([\d.]+)\s*%[^)]*\) were allocated to \d+ domestic mutual funds/i);
  if (funds) {
    const shares = integer(funds[2]!);
    if (integer(funds[1]!) !== totalShares || shares > totalShares ||
        !Number.isFinite(Number(funds[3])) || Math.abs(shares / totalShares * 100 - Number(funds[3])) > 0.00500001)
      throw new Error("Domestic mutual fund allocation does not reconcile.");
    book.mutualFundShares = shares;
  }
  return book;
}
