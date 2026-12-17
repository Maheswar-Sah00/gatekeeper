import {isMilestone} from "../ingestion/milestone";
import { z } from "zod";

// Source locators are reviewer-supplied metadata, never proof of independent verification.
const text = z.string().trim().min(2).max(180).regex(/^[^\u0000-\u001f]+$/);
const source = z.object({ file: text, locator: text }).strict();
const shares = z.number().int().positive().max(1e12);
const nameKey = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
const anchors = z.object({
  source,
  totalShares: shares,
  allocations: z.array(z.object({
    name: text,
    shares,
    category: z.enum(["Domestic mutual fund", "Foreign institution", "Other", "Unclassified"]),
  }).strict()).min(1).max(1000),
}).strict().superRefine((x, ctx) => {
  const names = new Set(x.allocations.map(a => nameKey(a.name)));
  if (names.size !== x.allocations.length)
    ctx.addIssue({ code: "custom", message: "Consolidate duplicate investor rows before calculating concentration." });
  if (x.allocations.reduce((n, a) => n + a.shares, 0) !== x.totalShares)
    ctx.addIssue({ code: "custom", message: "Allocated shares must reconcile to the disclosed anchor total." });
});

// Common asOf is the snapshot date. Each peer carries its own price date so
// cross-date, cross-period and standalone/consolidated comparisons are visible.
const observation = z.object({
  period: z.string().regex(/^FY20\d\d$/),
  basis: z.enum(["basic", "diluted"]),
  scope: z.enum(["standalone", "consolidated"]),
  priceRs: z.number().finite().min(0.01).max(1e9),
  epsRs: z.number().finite().min(-1e9).max(1e9).refine(n => n === 0 || Math.abs(n) >= 0.0001),
  source,
});
const peer = observation.extend({ name: text, priceDate: z.string().date() }).strict();
const valuation = observation.extend({
  peerPriceDate: z.string().date(),
  peers: z.array(peer).min(1).max(50),
}).strict();

export const marketSchema = z.object({
  issuerName: text,
  synthetic: z.boolean(),
  asOf: z.string().datetime({ offset: true }),
  retrievedAt: z.string().datetime({ offset: true }),
  anchors: anchors.optional(),
  valuation: valuation.optional(),
}).strict().superRefine((m, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const asOf = Date.parse(m.asOf), retrieved = Date.parse(m.retrievedAt);
  if (![asOf, retrieved].every(Number.isFinite) || asOf > retrieved || retrieved > Date.now())
    issue("Require valid timestamps with asOf ≤ retrievedAt ≤ now.");
  if (!m.anchors && !m.valuation) issue("Include anchor allocations or peer valuation.");
  if (!m.valuation) return;
  const v = m.valuation;
  if (v.peerPriceDate > m.asOf.slice(0, 10) || v.peers.some(p => p.priceDate > m.asOf.slice(0, 10)))
    issue("Peer prices cannot postdate the snapshot.");
  const names = [m.issuerName, ...v.peers.map(p => p.name)].map(nameKey);
  if (new Set(names).size !== names.length) issue("Peer names must be unique and exclude the issuer.");
});
export type Market = z.infer<typeof marketSchema>;

const pct = (ratio: number) => (ratio * 100).toFixed(2) + "%";
const cite = (s: z.infer<typeof source>) => s.file + " · " + s.locator;

function peerLines(v: z.infer<typeof valuation>): string[] {
  const multiples: number[] = [];
  const rows = v.peers.map(p => {
    const reason = p.period !== v.period ? "period" : p.basis !== v.basis ? "EPS basis" :
      p.scope !== v.scope ? "accounting scope" : p.priceDate !== v.peerPriceDate ? "price date" :
      p.epsRs <= 0 ? "nonpositive EPS" : "";
    if (!reason) multiples.push(p.priceRs / p.epsRs);
    return p.name + " " + (reason ? "(excluded · " + reason + ")" : (p.priceRs / p.epsRs).toFixed(2) + "×") +
      " [" + cite(p.source) + "]";
  });
  multiples.sort((a, b) => a - b);
  const n = multiples.length;
  const median = n ? (multiples[Math.floor((n - 1) / 2)]! + multiples[Math.floor(n / 2)]!) / 2 : null;
  const issuer = v.epsRs > 0 ? v.priceRs / v.epsRs : null;
  const gap = issuer !== null && median !== null ? issuer / median - 1 : null;
  return [
    `Valuation · ${v.period} ${v.scope} ${v.basis} P/E · ₹${v.priceRs} / ₹${v.epsRs} EPS = ${issuer === null ? "unavailable (nonpositive EPS)" : issuer.toFixed(2) + "×"} [${cite(v.source)}].`,
    `Valuation · Peer median at ${v.peerPriceDate} (${n}/${v.peers.length} comparable) · ${median === null ? "unavailable" : median.toFixed(2) + "×"}.` +
      (gap === null ? " Relative comparison unavailable." : Math.abs(gap) < 0.00005 ? " At median." :
        " Issuer at " + pct(Math.abs(gap)) + (gap > 0 ? " premium." : " discount.")),
    ...rows.map(row => "Valuation · " + row),
  ];
}

export function marketSummary(input: Market): string[] {
  const m = marketSchema.parse(input);
  const header = (m.synthetic ? "SYNTHETIC EXAMPLE" : "Manual snapshot · unverified") +
    " · " + m.issuerName + " · as of " + m.asOf + " · retrieved " + m.retrievedAt;
  const lines: string[] = [];
  const a = m.anchors;
  if (a) {
    const ranked = [...a.allocations].sort((x, y) => y.shares - x.shares);
    const share = (rows: typeof ranked) => pct(rows.reduce((n, row) => n + row.shares, 0) / a.totalShares);
    const groups = [...new Set(ranked.map(r => r.category))];
    lines.push("Anchor · " + header, `Anchor · ${ranked.length} investors · ${a.totalShares.toLocaleString("en-IN")} shares [${cite(a.source)}].`,
      "Anchor · Largest " + ranked[0]!.name + " " + share(ranked.slice(0, 1)) +
        [5, 10].filter(n => ranked.length >= n).map(n => " · top " + n + " " + share(ranked.slice(0, n))).join(""),
      "Anchor · " + groups.map(g => g + " " + share(ranked.filter(r => r.category === g))).join(" · "));
  } else lines.push("Anchor · No allocation snapshot supplied.");
  if (m.valuation) lines.push("Valuation · " + header, ...peerLines(m.valuation));
  else lines.push("Valuation · No peer snapshot supplied.");
  return lines;
}

const illustrative = { period: "FY2026", basis: "diluted", scope: "consolidated",
  source: { file: "Illustrative figures only", locator: "Fictional valuation table" } } as const;
const priceDate = "2026-10-07";
export const sampleMarket: Market = {
  issuerName: "Tonbo Imaging India Limited", synthetic: true,
  asOf: "2026-10-14T12:00:00+05:30", retrievedAt: "2026-10-14T12:15:00+05:30",
  anchors: { totalShares: 100000, source: { file: "Synthetic example", locator: "Illustrative allocation rows 1–3" },
    allocations: [
      { name: "Example A", category: "Domestic mutual fund", shares: 45000 },
      { name: "Example B", category: "Foreign institution", shares: 35000 },
      { name: "Example C", category: "Unclassified", shares: 20000 },
    ] },
  valuation: { ...illustrative, priceRs: 700, epsRs: 20, peerPriceDate: priceDate, peers: [
    { ...illustrative, priceDate, name: "Example peer A", priceRs: 300, epsRs: 10 },
    { ...illustrative, priceDate, name: "Example peer B", priceRs: 800, epsRs: 20 },
  ] },
};

// Manually transcribed from Tonbo_RHP.pdf (SHA-256 85e1fde8bb46…), PDF p.146,
// printed p.141. The cap is a separate scenario input, absent from this table.
export function getTonboValuation(capRs: number, capSource: string): string[] {
  const basis = { period: "FY2026", basis: "diluted", scope: "consolidated" } as const;
  const source = { file: "Tonbo_RHP.pdf", locator: "PDF p.146, printed p.141, table (f)" };
  const rows = [
    ["Paras Defence and Space Technologies", 1286.95, 10.93, "consolidated"],
    ["Data Patterns (India)", 4231, 48.47, "standalone"],
    ["Astra Microwave Products", 1701.15, 20.27, "consolidated"],
    ["Zen Technologies", 1580.35, 21.52, "consolidated"],
    ["Bharat Electronics", 378.85, 8.29, "consolidated"],
  ] as const;
  if (!text.safeParse(capSource).success || !Number.isFinite(capRs) || capRs <= 0) return [];
  return ["Valuation · Tonbo what-if only. Cap input from " + capSource + ". Historical BSE prices, using published rounded EPS.",
    ...peerLines({ ...basis, priceRs: capRs, epsRs: 8.88, source, peerPriceDate: priceDate,
      peers: rows.map(([name, priceRs, epsRs, scope]) => ({ ...basis, name, priceRs, epsRs, scope, priceDate, source })),
    })];
}


export function tonboLines(s:import("./case").CaseState,x:import("./scenario").Scenario|import("../ingestion/terms").Filing){
  if(isMilestone(s)){
    const eps=s.fields.find(f=>f.key==="diluted_eps"&&f.record.validationStatus==="verified")?.record.value;
    if(typeof eps!=="number" || eps<=0 || x.asOf<"2026-12-01")return ["Valuation · Check EPS and valuation date."];
    const peers=[["Bharat Forge",81.15],["Sona BLW Precision Forgings",89.21],["Happy Forgings",58.78],["Ramkrishna Forgings",198.16],["Shanthi Gears",48.34]] as const;
    const sorted=peers.map(r=>r[1]).sort((a,b)=>a-b);
    return ["Valuation · FY2026 diluted P/E at ₹"+x.cap+" / ₹"+eps+" = "+(x.cap/eps).toFixed(2)+"×. Reported EPS precedes the fresh issue. Source: Milestone RHP p.145 and "+("source" in x?x.source:x.name)+".",
    "RHP peer table · NSE closes on 30 Nov 2026. Four consolidated peers and one standalone peer (Shanthi Gears). Descriptive median "+sorted[2]+"×. Scope differs across issuers.",
    peers.map(([name,ratio])=>name+" "+ratio+"×").join(" · ")+" (PDF p.145)"];
  }
  if(s.isSample || s.sourceFile!=="Tonbo_RHP.pdf" || s.issuerName!=="Tonbo Imaging India Limited" ||
     !s.audit[0]?.action.includes("85e1fde8bb46")) return [];
  if(x.asOf<"2026-10-10") return ["Valuation · Scenario predates this RHP. Historical comparison withheld."];
  return getTonboValuation(x.cap,("source" in x?x.source:x.name).slice(0,145)+" · "+x.asOf);
}
