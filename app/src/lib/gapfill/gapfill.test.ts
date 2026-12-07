import { describe, expect, it } from "vitest";
import { reconcile, WEB_FIELDS, type Candidate } from "./gapfill";
import { snapshotPages } from "./snapshots";
import { applyGapFill } from "../case/apply-gapfill";
import { resolveException } from "../case/case";
import { sampleCase } from "../case/sample-case";
import { domainOf } from "./web-tools";

const c = (value: string | number, domain: string, rank: number): Candidate => ({
  value, quote: `price band of ₹${value}`, section: 1, snapshotId: `id-${domain}`, url: `https://www.${domain}/x`, domain, sourceKind: "exchange filing", rank, retrievedAt: "2026-12-07T08:00:00.000Z",
});

describe("gap-filling agent (code side)", () => {
  it("only accepts approved domains", () => {
    expect(domainOf("https://www.bseindia.com/a.pdf")).toBe("bseindia.com");
    expect(domainOf("https://evil-bseindia.com/a")).toBeNull();
    expect(domainOf("https://random-blog.com/tonbo")).toBeNull();
  });

  it("agrees when sources match, flags a conflict when they do not, never picks silently", () => {
    const s = reconcile(WEB_FIELDS, [
      { key: "price_band_high", c: c("700", "chittorgarh.com", 5) },
      { key: "price_band_high", c: c(700, "bseindia.com", 2) },
      { key: "anchor_price", c: c(700, "bseindia.com", 2) },
      { key: "anchor_price", c: c(665, "investorgain.com", 5) },
    ]);
    const cap = s.find((x) => x.key === "price_band_high")!;
    expect(cap.status).toBe("agreed");
    expect(cap.candidates[0]!.domain).toBe("bseindia.com"); // higher in the source hierarchy first
    expect(s.find((x) => x.key === "anchor_price")!.status).toBe("conflict");
  });

  it("turns findings into exceptions, keeps the snapshot as the source once a reviewer accepts", () => {
    const base = sampleCase();
    const sug = reconcile(WEB_FIELDS, [{ key: "anchor_amount_cr", c: c(255.36, "bseindia.com", 2) }]);
    let s = applyGapFill(base, { ranAt: "t", queries: [], snapshots: [], suggestions: sug, skipped: null, costUsd: 0 });
    const exc = s.exceptions.find((e) => e.id === "EXC-anchor_amount_cr")!;
    expect(exc.resolved).toBe(false);
    expect(s.fields.find((f) => f.key === "anchor_amount_cr")!.record.value).toBeNull(); // nothing applied yet
    s = resolveException(s, exc.id, "Analyst A", "255.36", "Accepted from the BSE anchor allocation snapshot.");
    const f = s.fields.find((x) => x.key === "anchor_amount_cr")!;
    expect(f.record.value).toBe(255.36);
    expect(f.record.pageOrSection).toMatch(/bseindia\.com snapshot id-bseindia\.com §1/);
  });

  it("splits a snapshot into numbered sections for the quote check", () => {
    const pages = snapshotPages(["a".repeat(3000), "b".repeat(3000), "c"].join("\n\n"));
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
  });
});
