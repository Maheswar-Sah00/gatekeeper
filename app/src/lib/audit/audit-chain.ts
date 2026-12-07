// Append-only, hash-chained audit log. Each entry's hash covers its content + the previous hash,
// so changing, deleting or reordering any past entry is detectable by verifyChain().
import { sha256Hex } from "./sha256";
import type { AuditEvent } from "../calc-engine/types";

export interface ChainedEvent extends AuditEvent {
  prevHash: string;
  hash: string;
}

export const GENESIS = "0".repeat(64);

function canonical(e: AuditEvent, prevHash: string): string {
  // fixed key order so the hash never depends on object construction order
  return JSON.stringify([e.version, e.timestamp, e.actor, e.action, e.beforeValue ?? null, e.afterValue ?? null, e.reason ?? null, prevHash]);
}

const sha256 = sha256Hex; // pure JS, identical to node:crypto, so the chain also verifies in the browser

export function appendEvent(chain: readonly ChainedEvent[], e: Omit<AuditEvent, "version">): ChainedEvent[] {
  const prevHash = chain.at(-1)?.hash ?? GENESIS;
  const event: AuditEvent = { ...e, version: chain.length + 1 };
  return [...chain, { ...event, prevHash, hash: sha256(canonical(event, prevHash)) }];
}

/** Returns the 1-based version of the first broken entry, or null if the chain is intact. */
export function verifyChain(chain: readonly ChainedEvent[]): number | null {
  let prev = GENESIS;
  for (let i = 0; i < chain.length; i++) {
    const c = chain[i]!;
    if (c.version !== i + 1 || c.prevHash !== prev || c.hash !== sha256(canonical(c, prev))) return i + 1;
    prev = c.hash;
  }
  return null;
}
