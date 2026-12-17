import {it,expect} from "vitest";
import {allotmentFacts,replayAllotment} from "./milestone-final";
import {extractTerms} from "./terms";
import fs from "node:fs";
import {type CaseState,gate,metricsFor,issueTerms} from "../case/case";
import {examples,attach} from "./evidence";
import {reconcile} from "../case/reconcile";
import {riskChecklist} from "../case/risk-checklist";
import {renderPack} from "../templates/pack";
import {isMilestone} from "./milestone";
import {extractMilestone} from "./milestone-extract";
import {ingestPdf} from "./pdf-pages";
const seed=()=>JSON.parse(fs.readFileSync("../data/processed/milestone-case.json","utf8")) as CaseState;
function reviewed(){
 const initial=seed();
 return examples(initial).filter(e=>e.issuer===initial.issuerName).reduce((s,e)=>attach(s,e,"Fixture reviewer","Test of dated public records."),initial);
}
it("re-extracts the complete source PDF without a model call",async()=>{
 const doc=await ingestPdf("../data/raw/Milestone_RHP.pdf");
 expect(doc.pageCount).toBe(543);
 const s=extractMilestone(doc);
 expect(s.fields).toEqual(seed().fields);
 expect(s.fields.find(f=>f.key==="total_borrowings_mn")?.record.value).toBe(4417.98);
 expect(s.fields.find(f=>f.key==="pat_fy_latest_mn")?.record.value).toBe(335.07);
 expect(s.fields.find(f=>f.key==="revenue_fy_prior_mn")?.record.value).toBe(5301.69);
},120000);
it("leaves share counts withheld while computing rupee ceilings and historical P/E",()=>{
 const s=reviewed();
 expect(isMilestone(s)).toBe(true);
 expect(s.filing?.lot).toBe(67);
 expect(s.anchorNotice?.book.totalShares).toBe(13175673);
 expect(issueTerms(s).shares).toBeNull();
 expect(metricsFor(s).find(m=>m.metric==="Maximum offer size")?.result).toBe(975);
 expect(metricsFor(s).find(m=>m.metric==="Cap / reported diluted EPS")?.result).toBeCloseTo(59.68,2);
 expect(metricsFor(s).some(m=>m.metric.includes("market cap"))).toBe(false);
 expect(riskChecklist(s).some(r=>r.id==="pure_ofs")).toBe(false);
 expect(gate(s).canGenerate).toBe(false);
});
it("preserves the printed return mismatch and avoids mixing issuers",async()=>{
 const s=reviewed();
 expect(reconcile(s).filter(r=>r.status==="Mismatch").map(r=>r.name)).toEqual(["Return on net worth"]);
 expect(()=>attach(s,examples(s).find(e=>e.issuer!==s.issuerName)!,"Maker","Testing issuer isolation")).toThrow();
 for(const kind of ["audit","exceptions"] as const){
   const f=await renderPack(s,kind);
   expect(new TextDecoder().decode(f.bytes)).not.toMatch(/tonbo/i);
 }
});

it("matches the actual price PDF and issuer before using terms",async()=>{
 const doc=await ingestPdf("../data/raw/Milestone_price.pdf");
 const s=reviewed();
 expect(s.filing).toMatchObject({...extractTerms(doc.pages,s.issuerName),hash:doc.sha256});
 expect(s.filing).toMatchObject({floor:211,cap:222,lot:67,method:"PDF text"});
 expect(()=>extractTerms(doc.pages,"Unrelated Limited")).toThrow();
},30000);
it("keeps allotment evidence out of the original case",()=>{
 const s=reviewed();
 const post=replayAllotment(s,"QA replay");
 expect(allotmentFacts(s)).toMatchObject({held:72172679,total:126036036,pct:57.26,groupSold:6945943});
 expect(post.exceptions.filter(e=>!e.resolved)).toHaveLength(0);
 expect(s.exceptions.filter(e=>!e.resolved)).toHaveLength(3);
 expect(issueTerms(post)).toMatchObject({fresh:36036036,ofs:7882879,shares:126036036});
 expect(s.fields.find(f=>f.key==="promoter_pledge_pct")?.record.value).toBe(0);
 expect(s.fields.find(f=>f.key==="auditor_qualifications")?.record.value).toContain("0.0047");
 expect(post.approval).toBeNull();
 expect(riskChecklist(post).some(r=>r.id==="unpaid_dues"&&r.triggered)).toBe(true);
 expect(replayAllotment(s,"QA replay",post.audit.at(-1)!.timestamp).audit.at(-1)?.hash).toBe(post.audit.at(-1)?.hash);
});
