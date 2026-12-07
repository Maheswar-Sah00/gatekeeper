// Deterministic retrieval: pick the pages each field is most likely on, so the model reads ~40 pages, not 554.
// Every page sent is listed in the audit log, and a field whose page wasn't sent is simply "not found" (never guessed).
import type { FieldSpec } from "./field-specs";
import type { SourcePage } from "./verify-citation";

export function selectPages(pages: SourcePage[], specs: FieldSpec[], opts: { perField?: number; alwaysFirst?: number } = {}): SourcePage[] {
  const perField = opts.perField ?? 3;
  const chosen = new Set<number>(pages.slice(0, opts.alwaysFirst ?? 3).map((p) => p.page)); // cover pages
  for (const spec of specs) {
    const flags = spec.find.flags.includes("g") ? spec.find.flags : spec.find.flags + "g";
    const re = new RegExp(spec.find.source, flags);
    const scored = pages
      .map((p) => ({ page: p.page, hits: (p.text.match(re) ?? []).length }))
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || a.page - b.page)
      .slice(0, perField);
    for (const s of scored) chosen.add(s.page);
  }
  // no silent truncation: the budget guard prices the full selection before any call
  return pages.filter((p) => chosen.has(p.page));
}
