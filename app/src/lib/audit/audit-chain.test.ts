import { describe, it, expect } from "vitest";
import { appendEvent, verifyChain, type ChainedEvent } from "./audit-chain";

function sample(): ChainedEvent[] {
  let c: ChainedEvent[] = [];
  c = appendEvent(c, { actor: "system", action: "extracted Total issue size", timestamp: "2026-12-07T10:00:00Z", afterValue: 852.18 });
  c = appendEvent(c, { actor: "system", action: "raised EXC-price_band_high", timestamp: "2026-12-07T10:00:01Z" });
  c = appendEvent(c, {
    actor: "A. Reviewer (DCM)",
    action: "resolved EXC-price_band_high",
    timestamp: "2026-12-07T10:05:00Z",
    beforeValue: 750,
    afterValue: 700,
    reason: "Cover page p.3 states ₹665–₹700; model misread.",
  });
  return c;
}

describe("hash-chained audit trail", () => {
  it("links each entry to the previous hash and verifies clean", () => {
    const c = sample();
    expect(c.map((e) => e.version)).toEqual([1, 2, 3]);
    expect(c[1]!.prevHash).toBe(c[0]!.hash);
    expect(verifyChain(c)).toBeNull();
  });

  it("detects an edited reviewer rationale", () => {
    const c = sample();
    c[2] = { ...c[2]!, reason: "approved" };
    expect(verifyChain(c)).toBe(3);
  });

  it("detects a changed value earlier in the chain, and a deleted entry", () => {
    const edited = sample();
    edited[0] = { ...edited[0]!, afterValue: 900 };
    expect(verifyChain(edited)).toBe(1);
    const deleted = sample();
    deleted.splice(1, 1);
    expect(verifyChain(deleted)).toBe(2);
  });
});
