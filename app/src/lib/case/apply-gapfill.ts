// Merge the gap-filling agent's findings into a case without changing any value: every finding becomes
// (or enriches) an exception the reviewer must accept. Pure; tested.
import type { Exception } from "../calc-engine/types";
import { appendEvent } from "../audit/audit-chain";
import type { GapFillResult } from "../gapfill/gapfill";
import type { CaseState } from "./case";

export function applyGapFill(s: CaseState, r: GapFillResult, now = new Date().toISOString()): CaseState {
  let fields = [...s.fields];
  let exceptions = [...s.exceptions];
  for (const sug of r.suggestions) {
    const id = `EXC-${sug.key}`;
    if (!fields.some((f) => f.key === sug.key)) {
      fields.push({
        key: sug.key,
        quote: null,
        record: { fieldName: sug.label, value: null, unit: sug.unit, period: null, sourceFile: "—", pageOrSection: "—", confidence: 0, validationStatus: "unavailable" },
      });
    }
    const values = [...new Set(sug.candidates.map((c) => String(c.value)))];
    const where = sug.candidates.map((c) => `${c.domain} (${c.sourceKind})`).join(", ");
    const description =
      sug.status === "conflict"
        ? `${sug.label}: sources disagree (${sug.candidates.map((c) => `${c.value} on ${c.domain}`).join(" vs ")}). Pick one and say why.`
        : `${sug.label}: not in the RHP; found as ${values[0]} on ${where}. Confirm before use.`;
    const suggestion = { status: sug.status, candidates: sug.candidates };
    const existing = exceptions.find((e) => e.id === id);
    if (existing && existing.resolved) continue; // never reopen a reviewer's decision
    const exc: Exception = {
      id,
      kind: sug.status === "conflict" ? "conflicting_values" : existing?.kind ?? "missing_field",
      description,
      relatedField: sug.label,
      severity: existing?.severity ?? "non_critical",
      resolved: false,
      suggestion,
    };
    exceptions = existing ? exceptions.map((e) => (e.id === id ? exc : e)) : [...exceptions, exc];
    if (sug.status === "conflict") {
      fields = fields.map((f) =>
        f.key === sug.key ? { ...f, record: { ...f.record, conflictingSources: sug.candidates.map((c) => ({ sourceFile: c.url, pageOrSection: `snapshot ${c.snapshotId} §${c.section}`, value: c.value })) } } : f
      );
    }
  }
  const audit = appendEvent(s.audit, {
    actor: "system",
    action: r.skipped
      ? `gap-filling agent skipped: ${r.skipped}`
      : `gap-filling agent: ${r.snapshots.length} snapshot(s) from approved sources, ${r.suggestions.length} suggestion(s), ${r.suggestions.filter((x) => x.status === "conflict").length} conflict(s)`,
    timestamp: now,
  });
  return {
    ...s,
    fields,
    exceptions,
    audit,
    gapfill: { ranAt: r.ranAt, queries: r.queries, skipped: r.skipped, costUsd: r.costUsd, snapshots: r.snapshots.map(({ id, url, domain, sourceKind, retrievedAt, sha256 }) => ({ id, url, domain, sourceKind, retrievedAt, sha256 })) },
  };
}
