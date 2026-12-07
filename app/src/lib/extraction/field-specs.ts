// The mandatory field catalogue (brief Task 2). `critical` decides whether a missing field
// blocks the recommendation (critical) or only shows in the exception report (non-critical).
// Indian RHPs state amounts in ₹ million; crore figures are derived in code (1 crore = 10 million), never by the model.
// `find` is a deterministic page-retrieval pattern: only pages matching some field's pattern are sent to the model.

export interface FieldSpec {
  key: string;
  label: string;
  unit: string | null;
  critical: boolean;
  hint: string; // where in an RHP it usually sits, to steer the model
  find: RegExp;
}

export const IPO_FIELDS: FieldSpec[] = [
  // Issue
  { key: "issuer_name", label: "Issuer name", unit: null, critical: true, hint: "cover page", find: /RED HERRING PROSPECTUS/i },
  { key: "issue_type", label: "Issue type (fresh / OFS / both)", unit: null, critical: true, hint: "cover page, 'Details of the Offer'", find: /DETAILS OF THE OFFER|OFFER FOR SALE SIZE/i },
  { key: "ofs_shares", label: "Offer for sale — number of equity shares", unit: "shares", critical: true, hint: "cover page", find: /OFFER FOR SALE SIZE|Offer for Sale of up to/i },
  { key: "fresh_issue_shares", label: "Fresh issue — number of equity shares", unit: "shares", critical: false, hint: "cover page", find: /FRESH ISSUE SIZE/i },
  { key: "price_band_low", label: "Price band — floor", unit: "₹/share", critical: true, hint: "price band advertisement (RHP often shows [●])", find: /PRICE BAND/i },
  { key: "price_band_high", label: "Price band — cap", unit: "₹/share", critical: true, hint: "price band advertisement (RHP often shows [●])", find: /PRICE BAND/i },
  { key: "face_value", label: "Face value per share", unit: "₹/share", critical: false, hint: "cover page", find: /face value of ₹/i },
  { key: "bid_open_date", label: "Bid/offer opening date", unit: null, critical: true, hint: "cover page / 'Offer Structure'", find: /BID\/OFFER OPENS ON|OFFER OPENS ON/i },
  { key: "bid_close_date", label: "Bid/offer closing date", unit: null, critical: true, hint: "cover page / 'Offer Structure'", find: /BID\/OFFER CLOSES ON|OFFER CLOSES ON/i },
  { key: "anchor_bid_date", label: "Anchor investor bidding date", unit: null, critical: false, hint: "cover page / 'Offer Structure'", find: /ANCHOR INVESTOR BID/i },
  { key: "book_running_lead_managers", label: "Book running lead managers", unit: null, critical: false, hint: "cover page", find: /BOOK RUNNING LEAD MANAGER/i },
  { key: "registrar", label: "Registrar to the offer", unit: null, critical: false, hint: "cover page", find: /REGISTRAR TO THE OFFER/i },
  // Financials (restated, ₹ million)
  { key: "revenue_fy_latest_mn", label: "Revenue from operations, latest full FY", unit: "₹ million", critical: true, hint: "'Summary of Restated Financial Information' / 'Summary of Financial Information'", find: /Revenue from operations/i },
  { key: "revenue_fy_prior_mn", label: "Revenue from operations, prior FY", unit: "₹ million", critical: true, hint: "same table, previous column", find: /Revenue from operations/i },
  { key: "ebitda_fy_latest_mn", label: "EBITDA, latest full FY", unit: "₹ million", critical: false, hint: "'Key Performance Indicators'", find: /\bEBITDA\b/ },
  { key: "pat_fy_latest_mn", label: "Restated profit after tax, latest full FY", unit: "₹ million", critical: true, hint: "restated summary", find: /profit (after tax|for the (year|period))|restated profit/i },
  { key: "pat_fy_prior_mn", label: "Restated profit after tax, prior FY", unit: "₹ million", critical: true, hint: "restated summary", find: /profit (after tax|for the (year|period))|restated profit/i },
  { key: "pat_fy_prior2_mn", label: "Restated profit after tax, two FYs back", unit: "₹ million", critical: true, hint: "restated summary", find: /profit (after tax|for the (year|period))|restated profit/i },
  { key: "stub_period", label: "Latest stub (interim) period in the restated statements", unit: null, critical: false, hint: "column header such as 'Three months ended June 30, 2026'", find: /(three|six|nine) months ended/i },
  { key: "pat_stub_mn", label: "Restated profit/(loss), latest stub period (negative if a loss)", unit: "₹ million", critical: false, hint: "first column of the restated summary; brackets mean a loss", find: /(three|six|nine) months ended/i },
  { key: "net_worth_mn", label: "Net worth, latest FY", unit: "₹ million", critical: true, hint: "restated summary", find: /\bnet worth\b/i },
  { key: "total_borrowings_mn", label: "Total borrowings, latest FY", unit: "₹ million", critical: false, hint: "'Capitalisation Statement' / 'Financial Indebtedness'", find: /total borrowings|capitali[sz]ation statement/i },
  // Shareholding / governance
  { key: "pre_issue_shares", label: "Pre-offer paid-up equity shares", unit: "shares", critical: true, hint: "'Capital Structure' / 'The Offer'", find: /(outstanding|issued, subscribed and paid[- ]up).{0,80}(prior to|before|pre)/is },
  { key: "promoter_holding_pre_pct", label: "Promoter & group holding pre-offer", unit: "%", critical: false, hint: "'Capital Structure' — shareholding", find: /promoter.{0,60}(pre-offer|pre-issue|shareholding)/is },
  { key: "promoter_holding_post_pct", label: "Promoter & group holding post-offer", unit: "%", critical: true, hint: "'Capital Structure' — shareholding post-offer", find: /post-offer|post-issue/i },
  { key: "promoter_pledge_pct", label: "Promoter shares pledged/encumbered", unit: "%", critical: false, hint: "'Capital Structure' — pledge disclosures", find: /pledge|encumb/i },
  { key: "credit_rating", label: "Issuer credit rating and outlook", unit: null, critical: true, hint: "rating rationale / 'Financial Indebtedness' (may be unrated)", find: /credit rating|\b(CRISIL|ICRA|CARE|India Ratings)\b/ },
  { key: "auditor_qualifications", label: "Auditor qualifications or emphasis of matter on restated financials", unit: null, critical: false, hint: "'Summary of the Offer Document' — qualifications", find: /AUDITOR.S OBSERVATIONS|qualifications, reservations or emphasis|no (audit )?qualifications in the auditor/i },
  { key: "top_customer_concentration_pct", label: "Revenue share of top customer(s)", unit: "%", critical: false, hint: "'Risk Factors' — customer concentration", find: /top (5|five|10|ten) customers|largest customer|single customer/i },
  { key: "top_customer_pct_stub", label: "Largest customer's share of revenue, latest interim (stub) period", unit: "%", critical: false, hint: "'Risk Factors' — customer concentration table, interim-period column", find: /Largest customer/i },
  { key: "top_customer_pct_fy_prior", label: "Largest customer's share of revenue, prior full FY", unit: "%", critical: false, hint: "'Risk Factors' — customer concentration table, prior-year column", find: /Largest customer/i },
  { key: "objects_of_issue", label: "Objects of the offer", unit: null, critical: false, hint: "'Objects of the Offer'", find: /OBJECTS OF THE OFFER/i },
];
