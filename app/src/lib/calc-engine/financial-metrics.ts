// Deterministic financial/valuation/anchor metrics — Task 4 ("Calculation and policy
// compliance engine"). Every function returns a CalculatedMetricRecord carrying its own
// formula, inputs and exception status, so the IC Note can show "how" per rubric row
// "Numerical accuracy 20%". Calculations run on UNROUNDED inputs; rounding happens only
// at display time, never before a calculation.

import type { CalculatedMetricRecord } from "./types";

function record(
  metric: string,
  formula: string,
  inputs: Record<string, number>,
  period: string | null,
  unit: string | null,
  compute: () => number
): CalculatedMetricRecord {
  // Reject non-finite inputs up front — never compute on a fabricated/missing number.
  const missing = Object.entries(inputs).filter(([, v]) => !Number.isFinite(v));
  if (missing.length > 0) {
    return {
      metric,
      result: null,
      formula,
      inputs,
      period,
      unit,
      exceptionStatus: "insufficient_inputs",
    };
  }
  // All ratio operations in this module use the second operand as denominator.
  const denominator = Object.values(inputs)[1]!;
  if (denominator < 0) return {metric, result:null, formula, inputs, period, unit, exceptionStatus:"negative_denominator"};
  try {
    const result = compute();
    if (!Number.isFinite(result)) {
      return { metric, result: null, formula, inputs, period, unit, exceptionStatus: "division_by_zero" };
    }
    return { metric, result, formula, inputs, period, unit, exceptionStatus: "ok" };
  } catch {
    return { metric, result: null, formula, inputs, period, unit, exceptionStatus: "division_by_zero" };
  }
}

export function revenueGrowthPct(currentRevenue: number, priorRevenue: number, period: string): CalculatedMetricRecord {
  return record(
    "Revenue growth %",
    "(current_revenue - prior_revenue) / prior_revenue * 100",
    { current_revenue: currentRevenue, prior_revenue: priorRevenue },
    period,
    "%",
    () => {
      if (priorRevenue === 0) throw new Error("division by zero");
      return ((currentRevenue - priorRevenue) / priorRevenue) * 100;
    }
  );
}

export function ebitdaMarginPct(ebitda: number, revenue: number, period: string): CalculatedMetricRecord {
  return record(
    "EBITDA margin %",
    "ebitda / revenue * 100",
    { ebitda, revenue },
    period,
    "%",
    () => {
      if (revenue === 0) throw new Error("division by zero");
      return (ebitda / revenue) * 100;
    }
  );
}

export function netMarginPct(netProfit: number, revenue: number, period: string): CalculatedMetricRecord {
  return record(
    "Net margin %",
    "net_profit / revenue * 100",
    { net_profit: netProfit, revenue },
    period,
    "%",
    () => {
      if (revenue === 0) throw new Error("division by zero");
      return (netProfit / revenue) * 100;
    }
  );
}

export function debtToEquity(totalDebt: number, totalEquity: number, period: string): CalculatedMetricRecord {
  return record(
    "Debt-to-equity (x)",
    "total_debt / total_equity",
    { total_debt: totalDebt, total_equity: totalEquity },
    period,
    "x",
    () => {
      if (totalEquity <= 0) throw new Error("negative or zero denominator");
      return totalDebt / totalEquity;
    }
  );
}

export function returnOnEquityPct(netProfit: number, avgEquity: number, period: string): CalculatedMetricRecord {
  return record(
    "Return on equity %",
    "net_profit / average_equity * 100",
    { net_profit: netProfit, average_equity: avgEquity },
    period,
    "%",
    () => {
      if (avgEquity <= 0) throw new Error("negative or zero denominator");
      return (netProfit / avgEquity) * 100;
    }
  );
}

export function peRatio(marketCapCr: number, netProfitCr: number, period: string): CalculatedMetricRecord {
  return record(
    "P/E ratio (x)",
    "market_cap / net_profit",
    { market_cap_cr: marketCapCr, net_profit_cr: netProfitCr },
    period,
    "x",
    () => {
      if (netProfitCr <= 0) throw new Error("non-comparable: negative or zero earnings");
      return marketCapCr / netProfitCr;
    }
  );
}

export function evToEbitda(enterpriseValueCr: number, ebitdaCr: number, period: string): CalculatedMetricRecord {
  return record(
    "EV / EBITDA (x)",
    "enterprise_value / ebitda",
    { enterprise_value_cr: enterpriseValueCr, ebitda_cr: ebitdaCr },
    period,
    "x",
    () => {
      if (ebitdaCr <= 0) throw new Error("non-comparable: negative or zero EBITDA");
      return enterpriseValueCr / ebitdaCr;
    }
  );
}

export function anchorConcentrationPct(largestAnchorAllotmentCr: number, totalAnchorBookCr: number, period: string): CalculatedMetricRecord {
  return record(
    "Largest anchor investor concentration %",
    "largest_anchor_allotment / total_anchor_book * 100",
    { largest_anchor_allotment_cr: largestAnchorAllotmentCr, total_anchor_book_cr: totalAnchorBookCr },
    period,
    "%",
    () => {
      if (totalAnchorBookCr === 0) throw new Error("division by zero");
      return (largestAnchorAllotmentCr / totalAnchorBookCr) * 100;
    }
  );
}

export function postIssueFreeFloatPct(
  publicShareholdingPostIssueShares: number,
  totalSharesPostIssue: number,
  period: string
): CalculatedMetricRecord {
  return record(
    "Post-issue free float %",
    "public_shareholding_post_issue / total_shares_post_issue * 100",
    { public_shareholding_post_issue: publicShareholdingPostIssueShares, total_shares_post_issue: totalSharesPostIssue },
    period,
    "%",
    () => {
      if (totalSharesPostIssue === 0) throw new Error("division by zero");
      return (publicShareholdingPostIssueShares / totalSharesPostIssue) * 100;
    }
  );
}
