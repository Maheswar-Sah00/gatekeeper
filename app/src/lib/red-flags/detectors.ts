import type {
  RedFlagSignal,
  CustomerConcentration,
  RelatedPartyFundFlow,
  PledgeDataPoint,
  AuditorQualification,
  OfficerResignation,
  VendorRecord,
  RiskFactor,
} from "./types";

/**
 * Customer/revenue concentration flag.
 * Modeled on DroneAcharya Aerial Innovations (SEBI order, 28 Nov 2025): ~35% of FY24
 * revenue (₹12.35 cr) came from just two entities (Triconix, IRed) with no goods/services
 * actually delivered — SEBI found the revenue fictitious.
 * Threshold: flag when any two-or-fewer-customer group exceeds 25% of total revenue,
 * escalate to critical when delivery cannot be confirmed from disclosed evidence.
 *
 * IMPORTANT: `customers` must list only individually named customer entities — never
 * include an aggregate "rest of book" row, since it would out-rank genuine top customers
 * once sorted by revenue share and corrupt the top-2 calculation.
 */
export function detectCustomerConcentration(
  customers: CustomerConcentration[],
  totalRevenueCr: number
): RedFlagSignal {
  const sorted = [...customers].sort((a, b) => b.revenueShareCr - a.revenueShareCr);
  const topTwo = sorted.slice(0, 2);
  const topTwoShareCr = topTwo.reduce((sum, c) => sum + c.revenueShareCr, 0);
  const topTwoPct = totalRevenueCr > 0 ? (topTwoShareCr / totalRevenueCr) * 100 : 0;
  const anyUndeliveredOrUnknown = topTwo.some((c) => c.deliveryConfirmed !== true);
  const triggered = topTwoPct >= 25;

  return {
    id: "customer_concentration",
    label: "Revenue concentration in ≤2 customers",
    severity: triggered && anyUndeliveredOrUnknown ? "critical" : triggered ? "material" : "watch",
    evidence: {
      topTwoCustomers: topTwo.map((c) => c.customerName).join(", ") || "none",
      topTwoRevenueShareCr: topTwoShareCr,
      topTwoSharePct: Number(topTwoPct.toFixed(2)),
      totalRevenueCr,
      deliveryConfirmedForBoth: !anyUndeliveredOrUnknown,
    },
    rationale: triggered
      ? `${topTwoPct.toFixed(1)}% of disclosed revenue comes from just ${topTwo.length} customer(s)${
          anyUndeliveredOrUnknown ? ", and delivery of goods/services to at least one is not independently confirmed" : ""
        }. This is the exact shape of DroneAcharya's SEBI-found fictitious revenue (two customers, no delivery).`
      : "Customer concentration within normal range.",
    modeledOn: "DroneAcharya Aerial Innovations, SEBI order 28-Nov-2025",
    triggered,
  };
}

/**
 * Related-party / promoter-linked fund-flow disclosure flag.
 * Modeled on DroneAcharya: an undisclosed ₹10.6 cr fund flow to a wholly promoter-owned
 * entity (Awyam Synergies), never disclosed in annual filings or the IPO documents.
 */
export function detectUndisclosedRelatedPartyFlows(flows: RelatedPartyFundFlow[]): RedFlagSignal {
  const undisclosedPromoterFlows = flows.filter((f) => f.isPromoterOwned && !f.disclosed);
  const totalUndisclosedCr = undisclosedPromoterFlows.reduce((sum, f) => sum + f.amountCr, 0);
  const triggered = undisclosedPromoterFlows.length > 0;

  return {
    id: "undisclosed_related_party_flow",
    label: "Undisclosed fund flow to promoter-owned entity",
    severity: triggered ? "critical" : "watch",
    evidence: {
      undisclosedCount: undisclosedPromoterFlows.length,
      totalUndisclosedCr,
      counterparties: undisclosedPromoterFlows.map((f) => f.counterpartyName).join(", ") || "none",
    },
    rationale: triggered
      ? `₹${totalUndisclosedCr.toLocaleString("en-IN")} crore routed to promoter-owned ${
          undisclosedPromoterFlows.length === 1 ? "entity" : "entities"
        } with no disclosure in annual filings or IPO documents — the same pattern SEBI found undisclosed at DroneAcharya (₹10.6 cr to Awyam Synergies).`
      : "No undisclosed promoter-linked fund flows detected.",
    modeledOn: "DroneAcharya Aerial Innovations, SEBI order 28-Nov-2025",
    triggered,
  };
}

/**
 * Promoter share-pledge trend flag — flags both absolute level AND rate of change.
 * Modeled on Varanium Cloud / Add-Shop E-Retail: pledge jumped 11% -> 64% in ~6 months,
 * and on WeWork India: 53%+ of promoter (Embassy Buildcon) shares pledged pre-IPO against
 * ~₹2,065 cr borrowings, disclosed in risk factors but weighted lightly by anchors.
 */
export function detectPledgeTrend(history: PledgeDataPoint[]): RedFlagSignal {
  if (history.length === 0) {
    return {
      id: "promoter_pledge_trend",
      label: "Promoter share pledge level/trend",
      severity: "watch",
      evidence: {},
      rationale: "No pledge history supplied.",
      modeledOn: "Varanium Cloud / WeWork India patterns",
      triggered: false,
    };
  }
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1]!;
  const earliest = sorted[0]!;
  const deltaPct = latest.pledgedPct - earliest.pledgedPct;
  const highAbsoluteLevel = latest.pledgedPct >= 50; // WeWork India: 53%+
  const sharpIncrease = deltaPct >= 30; // Varanium: 11% -> 64%, a 53pt jump
  const triggered = highAbsoluteLevel || sharpIncrease;

  return {
    id: "promoter_pledge_trend",
    label: "Promoter share pledge level/trend",
    severity: sharpIncrease && highAbsoluteLevel ? "critical" : triggered ? "material" : "watch",
    evidence: {
      earliestDate: earliest.date,
      earliestPct: earliest.pledgedPct,
      latestDate: latest.date,
      latestPct: latest.pledgedPct,
      deltaPct: Number(deltaPct.toFixed(1)),
    },
    rationale: triggered
      ? `Promoter pledge ${highAbsoluteLevel ? `is at ${latest.pledgedPct}% of holding` : ""}${
          highAbsoluteLevel && sharpIncrease ? " and " : ""
        }${sharpIncrease ? `rose ${deltaPct.toFixed(0)} points between ${earliest.date} and ${latest.date}` : ""}. ${
          highAbsoluteLevel ? "WeWork India's promoter had 53%+ pledged against ~₹2,065 cr borrowings pre-IPO." : ""
        }${sharpIncrease ? " Varanium Cloud's pledge rose from 11% to 64% in six months shortly before its fraud was uncovered." : ""}`.trim()
      : "Pledge level and trend within normal range.",
    modeledOn: "Varanium Cloud (ValueResearch); WeWork India (InGovern, Business Standard)",
    triggered,
  };
}

/**
 * Auditor qualification / non-operating-profit flag.
 * Modeled on WeWork India: repeated audit qualifications FY22-FY24 on internal financial
 * controls, and an FY25 "profit" of ₹128 cr driven mainly by a ₹286 cr deferred-tax
 * credit rather than operations.
 */
export function detectAuditorQualifications(
  qualifications: AuditorQualification[],
  opts?: { reportedProfitCr?: number; nonOperatingComponentCr?: number }
): RedFlagSignal {
  const repeatedAcrossYears = new Set(qualifications.map((q) => q.fiscalYear)).size >= 2;
  const nonOperatingDrivenProfit =
    opts?.reportedProfitCr != null &&
    opts?.nonOperatingComponentCr != null &&
    opts.reportedProfitCr > 0 &&
    opts.nonOperatingComponentCr / opts.reportedProfitCr >= 0.5;
  const triggered = qualifications.length > 0 || nonOperatingDrivenProfit;

  return {
    id: "auditor_qualifications",
    label: "Auditor qualifications / non-operating profit reliance",
    severity: repeatedAcrossYears && nonOperatingDrivenProfit ? "critical" : triggered ? "material" : "watch",
    evidence: {
      qualificationCount: qualifications.length,
      fiscalYearsAffected: [...new Set(qualifications.map((q) => q.fiscalYear))].join(", ") || "none",
      reportedProfitCr: opts?.reportedProfitCr ?? null,
      nonOperatingComponentCr: opts?.nonOperatingComponentCr ?? null,
      nonOperatingSharePct:
        nonOperatingDrivenProfit && opts?.reportedProfitCr
          ? Number(((opts.nonOperatingComponentCr! / opts.reportedProfitCr) * 100).toFixed(1))
          : null,
    },
    rationale: triggered
      ? `${qualifications.length} auditor qualification(s) across ${
          [...new Set(qualifications.map((q) => q.fiscalYear))].length
        } fiscal year(s)${
          nonOperatingDrivenProfit
            ? `; reported profit is majority driven by a non-operating item (₹${opts!.nonOperatingComponentCr} cr of ₹${opts!.reportedProfitCr} cr)`
            : ""
        }. This is WeWork India's pattern: repeated FY22-FY24 qualifications plus an FY25 "profit" mainly from a ₹286 cr deferred-tax credit, flagged by InGovern before listing and still priced over by anchors.`
      : "No material auditor qualifications or non-operating-profit reliance detected.",
    modeledOn: "WeWork India Management, InGovern pre-IPO governance report (Oct 2025)",
    triggered,
  };
}

/**
 * Vendor/counterparty verification flag.
 * Modeled on Trafiksol ITS Technologies: SEBI found a named vendor was effectively a
 * shell entity with fabricated profiles/forged financials, discovered only after listing
 * was deferred on investor complaints.
 */
export function detectVendorRisk(vendors: VendorRecord[], ipoDate: string): RedFlagSignal {
  const ipoTime = new Date(ipoDate).getTime();
  const flaggedVendors = vendors.filter((v) => {
    const ageFlag =
      v.registrationDate != null &&
      (ipoTime - new Date(v.registrationDate).getTime()) / (1000 * 60 * 60 * 24 * 365) < 2; // <2yr old
    const footprintFlag = v.verifiableFootprint !== true;
    const concentrationFlag = v.contractValueCr >= 10; // material contract size
    return (ageFlag || footprintFlag) && concentrationFlag;
  });
  const triggered = flaggedVendors.length > 0;

  return {
    id: "vendor_counterparty_risk",
    label: "Material vendor with weak verification signal",
    severity: triggered ? "critical" : "watch",
    evidence: {
      flaggedVendorCount: flaggedVendors.length,
      flaggedVendors: flaggedVendors.map((v) => v.name).join(", ") || "none",
      totalFlaggedContractValueCr: flaggedVendors.reduce((s, v) => s + v.contractValueCr, 0),
    },
    rationale: triggered
      ? `${flaggedVendors.length} material vendor(s) (₹${flaggedVendors
          .reduce((s, v) => s + v.contractValueCr, 0)
          .toLocaleString("en-IN")} cr combined) show a recent-registration and/or unverifiable-footprint pattern. SEBI found Trafiksol's named vendor was a shell entity with fabricated financials — this detector would have scored that relationship before listing, not after an investor complaint.`
      : "No material vendor flagged for weak verification signal.",
    modeledOn: "Trafiksol ITS Technologies, SEBI interim order 3-Dec-2024 / final order Aug-2026",
    triggered,
  };
}

/**
 * Officer-resignation-cascade flag.
 * Modeled on Kalahridhaan Trendz, where SEBI itself noted a chain of resignations
 * (company secretary, then two independent directors, then CFO) "puts the affairs of
 * the company under a cloud of suspicion" — a general pattern worth flagging on its own.
 */
export function detectResignationCascade(resignations: OfficerResignation[]): RedFlagSignal {
  const sorted = [...resignations].sort((a, b) => a.date.localeCompare(b.date));
  // Cascade = 3+ distinct senior roles resigning within a 12-month window.
  let triggered = false;
  let windowRoles: OfficerResignation[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const windowStart = new Date(sorted[i]!.date).getTime();
    const inWindow = sorted.filter(
      (r) => new Date(r.date).getTime() - windowStart <= 1000 * 60 * 60 * 24 * 365 && new Date(r.date).getTime() >= windowStart
    );
    const distinctRoles = new Set(inWindow.map((r) => r.role));
    if (distinctRoles.size >= 3) {
      triggered = true;
      windowRoles = inWindow;
      break;
    }
  }

  return {
    id: "officer_resignation_cascade",
    label: "Senior officer resignation cascade",
    severity: triggered ? "material" : "watch",
    evidence: {
      totalResignations: resignations.length,
      cascadeRoles: windowRoles.map((r) => `${r.role} (${r.date})`).join(", ") || "none",
    },
    rationale: triggered
      ? `${windowRoles.length} senior roles (${[...new Set(windowRoles.map((r) => r.role))].join(", ")}) resigned within a 12-month window. SEBI itself treated this exact pattern — a resignation chain across company secretary, independent directors and CFO — as putting "the affairs of the company under a cloud of suspicion" at Kalahridhaan Trendz.`
      : "No resignation cascade detected.",
    modeledOn: "Kalahridhaan Trendz, SEBI order",
    triggered,
  };
}

/**
 * Risk-factor materiality ranking.
 * Per the "materiality not likelihood" standard used in DRHP review (LiveLaw), and
 * SEBI's own finding that ~46% of its DRHP observations concern the Risk Factors section
 * (Uniqus/IVCA study), this re-ranks disclosed risk factors by potential rupee impact
 * rather than trusting the issuer's own listed order — surfacing anything the issuer
 * buried low that should be read first.
 */
export function rankRiskFactorsByMateriality(factors: RiskFactor[]): {
  reranked: RiskFactor[];
  buriedMaterialRisks: RiskFactor[];
} {
  const withImpact = factors.filter((f) => f.potentialImpactCr != null);
  const reranked = [...withImpact].sort((a, b) => (b.potentialImpactCr ?? 0) - (a.potentialImpactCr ?? 0));
  // "Buried": disclosed rank is in the bottom half of the list but impact is in the top third.
  // Use ceil() so a 4-item list's "top third" is 2 items, not 1 (floor() would make the
  // threshold the single highest item, excluding everything else from "top third").
  const topThirdCount = Math.max(1, Math.ceil(reranked.length / 3));
  const topThirdThreshold = reranked[topThirdCount - 1]?.potentialImpactCr ?? Infinity;
  const medianDisclosedRank = factors.length > 0 ? factors.length / 2 : 0;
  const buriedMaterialRisks = withImpact.filter(
    (f) => (f.potentialImpactCr ?? 0) >= topThirdThreshold && f.disclosedRank > medianDisclosedRank
  );
  return { reranked, buriedMaterialRisks };
}
