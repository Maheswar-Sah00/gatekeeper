// Red-Flag Early-Warning layer — deterministic signal detectors, benchmarked against
// real SEBI enforcement cases (see ../../../../TRACK_DECISION.md "Elevated concept").
// Every detector is a pure function over disclosed numbers: no LLM judgment call decides
// whether something is a red flag. An LLM may only help *locate* the numbers in a document
// (that's the extraction module's job) — never decide what they mean.

export type RedFlagSeverity = "critical" | "material" | "watch";

export interface RedFlagSignal {
  id: string;
  label: string;
  severity: RedFlagSeverity;
  /** the disclosed figures that triggered this signal */
  evidence: Record<string, string | number | boolean | null>;
  /** plain-language explanation a non-specialist reviewer can act on */
  rationale: string;
  /** the real enforcement case this detector pattern is modeled on */
  modeledOn: string;
  triggered: boolean;
}

export interface CustomerConcentration {
  customerName: string;
  revenueShareCr: number;
  /** does the issuer's disclosure confirm goods/services were actually delivered? */
  deliveryConfirmed: boolean | "unknown";
}

export interface RelatedPartyFundFlow {
  counterpartyName: string;
  isPromoterOwned: boolean;
  amountCr: number;
  /** was this flow disclosed in the RHP / annual filings? */
  disclosed: boolean;
}

export interface PledgeDataPoint {
  date: string; // ISO date
  pledgedPct: number; // % of promoter holding pledged
}

export interface AuditorQualification {
  fiscalYear: string;
  qualificationType: "going_concern" | "internal_controls" | "revenue_recognition" | "other";
  description: string;
}

export interface OfficerResignation {
  role: "company_secretary" | "independent_director" | "cfo" | "auditor" | "other";
  date: string;
  reasonGiven: string | null;
}

export interface VendorRecord {
  name: string;
  registrationDate: string | null;
  contractValueCr: number;
  /** does the vendor have any independently verifiable operating footprint? */
  verifiableFootprint: boolean | "unknown";
}

export interface RiskFactor {
  text: string;
  /** issuer's own ordering/prominence in the RHP, 1 = listed first */
  disclosedRank: number;
  /** potential rupee impact if the risk materialises, if estimable */
  potentialImpactCr: number | null;
  category: "financial" | "operational" | "legal" | "regulatory" | "related_party" | "other";
}
