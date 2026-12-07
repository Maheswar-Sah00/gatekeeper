// Core data model, taken directly from the AUreka PS2 brief's
// "Required Outputs" / "Output object" tables (see ../../../../themes/UC2_IPO_Note_Automation.md section 5).
// Keeping these exact field names so the generated IPO Working / IC Note / audit export
// can be checked line-for-line against the brief's evaluation criteria.

export type ValidationStatus = "verified" | "flagged" | "unavailable";
export type ComplianceStatus = "pass" | "fail" | "conditional" | "manual_review";

/** One fact pulled from a source document, never fabricated. */
export interface ExtractedFieldRecord {
  fieldName: string;
  value: string | number | null;
  unit: string | null;
  period: string | null;
  sourceFile: string;
  pageOrSection: string;
  confidence: number; // 0..1
  validationStatus: ValidationStatus;
  /** set when sources disagreed; never silently resolved */
  conflictingSources?: { sourceFile: string; pageOrSection: string; value: string | number }[];
}

/** A deterministically computed number — never produced by an LLM. */
export interface CalculatedMetricRecord {
  metric: string;
  result: number | null;
  formula: string;
  inputs: Record<string, number>;
  period: string | null;
  unit: string | null;
  exceptionStatus: "ok" | "division_by_zero" | "negative_denominator" | "non_comparable_period" | "insufficient_inputs";
}

/** One row of the seven mandatory Investment Policy checks (+ issuer/annual/exposure limits). */
export interface ComplianceTestRecord {
  rule: string;
  policyClause: string;
  threshold: string;
  actualValue: string | number | null;
  status: ComplianceStatus;
  reviewerNote?: string;
}

export interface ICNoteSection {
  sectionName: string;
  verifiedFacts: ExtractedFieldRecord[];
  calculatedFacts: CalculatedMetricRecord[];
  narrative: string;
  sources: string[];
  reviewerStatus: "draft" | "approved" | "needs_revision";
}

export interface AuditEvent {
  actor: string; // "system" or reviewer name
  action: string;
  timestamp: string; // ISO 8601
  beforeValue?: string | number | null;
  afterValue?: string | number | null;
  reason?: string;
  version: number;
}

/** A conflict or gap raised during Task 3 — never auto-resolved. */
export interface Exception {
  id: string;
  kind: "missing_field" | "conflicting_values" | "stale_market_data" | "unsupported_calculation" | "low_confidence" | "policy_breach";
  description: string;
  relatedField?: string;
  severity: "critical" | "non_critical";
  resolved: boolean;
  resolution?: { reviewer: string; selectedValue: string | number; rationale: string; timestamp: string };
  /** Value(s) the gap-filling agent found in dated public snapshots; applied only when a reviewer accepts. */
  suggestion?: {
    status: "agreed" | "conflict";
    candidates: { value: string | number; quote: string; section: number; snapshotId: string; url: string; domain: string; sourceKind: string; rank: number; retrievedAt: string }[];
  };
}
