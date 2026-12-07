// Build the live review case from a real extraction run (data/processed/<doc>.extraction.json).
import fs from "node:fs";
import path from "node:path";
import { IPO_FIELDS } from "../extraction/field-specs";
import type { ExtractionResult } from "../extraction/extract-fields";
import { appendEvent, type ChainedEvent } from "../audit/audit-chain";
import type { CaseState } from "./case";

export interface SavedExtraction extends ExtractionResult {
  sha256: string;
  pagesSent: number[];
  seconds: number;
}

export const PROCESSED_DIR = path.resolve(process.cwd(), "../data/processed");

export function loadExtraction(name = "Tonbo_RHP"): SavedExtraction | null {
  const f = path.join(PROCESSED_DIR, `${name}.extraction.json`);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as SavedExtraction) : null;
}

export function caseFromExtraction(x: SavedExtraction, sourceFile = "Tonbo_RHP.pdf", now = new Date().toISOString()): CaseState {
  const fields = IPO_FIELDS.flatMap((spec) => {
    const record = x.records.find((r) => r.fieldName === spec.label);
    return record ? [{ key: spec.key, record, quote: x.proposals.find((p) => p.key === spec.key)?.quote ?? null }] : [];
  });
  let audit: ChainedEvent[] = [];
  audit = appendEvent(audit, { actor: "system", action: `ingested ${sourceFile} (sha256 ${x.sha256.slice(0, 12)}…, 554 pages)`, timestamp: now });
  audit = appendEvent(audit, { actor: "system", action: `sent ${x.pagesSent.length} retrieved pages to the model: ${x.pagesSent.join(",")}`, timestamp: now });
  const verified = Object.values(x.checks).filter((c) => c === "verified").length;
  audit = appendEvent(audit, { actor: "system", action: `extracted ${fields.length} fields in ${x.seconds}s; ${verified} verified against the cited page by code`, timestamp: now });
  audit = appendEvent(audit, {
    actor: "system",
    action: `raised ${x.exceptions.length} exceptions (${x.exceptions.filter((e) => e.severity === "critical").length} critical)`,
    timestamp: now,
  });
  return {
    issuerName: String(fields.find((f) => f.key === "issuer_name")?.record.value ?? "Issuer"),
    sourceFile,
    isSample: false,
    fields,
    // Bank-internal inputs: placeholders until the Capital Market Exposure summary (30-Sep-2026) is provided.
    internal: {
      proposedBidCr: 40,
      bankHoldingPct: 0,
      limits: { issuerLimitCr: 100, issuerUtilisedCr: 0, annualLimitCr: 1000, annualUtilisedCr: 400, exposureLimitCr: 5000, exposureUtilisedCr: 2000 },
    },
    exceptions: x.exceptions,
    audit,
    approval: null,
  };
}
