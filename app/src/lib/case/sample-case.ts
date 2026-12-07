// SAMPLE case used until the official Tonbo RHP is ingested. Only publicly reported offer terms are filled;
// everything else is deliberately left missing so the reviewer flow is exercised honestly.
// price_band_high carries a deliberate model misread (750 vs 700 in the quote) to show the citation check catching it.
import { IPO_FIELDS } from "../extraction/field-specs";
import type { Exception } from "../calc-engine/types";
import { appendEvent, type ChainedEvent } from "../audit/audit-chain";
import type { CaseField, CaseState } from "./case";

const SOURCE = "Tonbo_RHP.pdf (sample)";

const known: Record<string, { value: string | number; page: number; quote: string; status?: "flagged" }> = {
  issuer_name: { value: "Tonbo Imaging India Limited", page: 1, quote: "TONBO IMAGING INDIA LIMITED" },
  issue_type: { value: "Offer for sale", page: 1, quote: "THE OFFER IS AN OFFER FOR SALE OF EQUITY SHARES" },
  ofs_shares: { value: 12174046, page: 1, quote: "Up to 12,174,046 Equity Shares" },
  price_band_low: { value: 665, page: 2, quote: "PRICE BAND: ₹ 665 TO ₹ 700 PER EQUITY SHARE" },
  price_band_high: { value: 750, page: 2, quote: "PRICE BAND: ₹ 665 TO ₹ 700 PER EQUITY SHARE", status: "flagged" },
  book_running_lead_managers: { value: "JM Financial Limited, IIFL Capital Services Limited", page: 1, quote: "JM FINANCIAL LIMITED, IIFL CAPITAL SERVICES LIMITED" },
};

export function sampleCase(now = "2026-12-07T09:00:00.000Z"): CaseState {
  const fields: CaseField[] = IPO_FIELDS.map((spec) => {
    const k = known[spec.key];
    return {
      key: spec.key,
      quote: k?.quote ?? null,
      record: {
        fieldName: spec.label,
        value: k ? k.value : null,
        unit: spec.unit,
        period: spec.key.includes("fy") ? "FY (latest restated)" : "IPO",
        sourceFile: SOURCE,
        pageOrSection: k ? `p.${k.page}` : "—",
        confidence: k ? (k.status ? 0.71 : 0.97) : 0,
        validationStatus: k ? (k.status ?? "verified") : "unavailable",
      },
    };
  });

  const exceptions: Exception[] = IPO_FIELDS.filter((s) => !known[s.key] || known[s.key]!.status).map((s) => ({
    id: `EXC-${s.key}`,
    kind: known[s.key] ? "low_confidence" : "missing_field",
    description: known[s.key]
      ? `${s.label}: value "${known[s.key]!.value}" does not appear in the cited text on p.${known[s.key]!.page}.`
      : `${s.label} not found in ${SOURCE}.`,
    relatedField: s.label,
    severity: s.critical ? "critical" : "non_critical",
    resolved: false,
  }));

  let audit: ChainedEvent[] = [];
  audit = appendEvent(audit, { actor: "system", action: `ingested ${SOURCE}`, timestamp: now });
  audit = appendEvent(audit, { actor: "system", action: `extracted ${fields.length} fields; ${Object.keys(known).length} with citations`, timestamp: now });
  audit = appendEvent(audit, { actor: "system", action: `raised ${exceptions.length} exceptions (${exceptions.filter((e) => e.severity === "critical").length} critical)`, timestamp: now });

  return {
    issuerName: "Tonbo Imaging India Limited",
    sourceFile: SOURCE,
    isSample: true,
    fields,
    internal: {
      proposedBidCr: 40,
      bankHoldingPct: 0,
      limits: { issuerLimitCr: 100, issuerUtilisedCr: 0, annualLimitCr: 1000, annualUtilisedCr: 400, exposureLimitCr: 5000, exposureUtilisedCr: 2000 },
    },
    exceptions,
    audit,
    approval: null,
  };
}
