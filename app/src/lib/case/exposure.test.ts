import {it,expect} from "vitest";
import fs from "node:fs";
import {metricsFor,saveExposure,saveScenario,gate,type CaseState} from "./case";
import {exposureView} from "./exposure";
import {examples,attach} from "../ingestion/evidence";
import {renderPack} from "../templates/pack";
import ExcelJS from "exceljs";
const seed=JSON.parse(fs.readFileSync("../data/processed/milestone-case.json","utf8")) as CaseState;
const maker="QA maker";
const accepted=attach(seed,examples(seed)[0]!,maker,"Checked PDF terms for testing");
const asOf="2026-12-07";
const s=saveScenario(accepted,{asOf,mode:"budget",amount:15000,lot:67,floor:211,cap:222,issuer:1,annual:1,exposure:1,group:1,source:"QA budget"},maker);
const x={issuerName:s.issuerName,asOf,source:"QA file page 1",currency:"INR",issuer:{limit:14873.99,used:0},annual:{limit:15000,used:126},exposure:{limit:20000,used:50},groupUsed:500000000};
it("screens imported balances to the paise against the larger cash requirement",async()=>{
 const state=saveExposure(s,x,maker);
 const v=exposureView(state)!;
 expect(v.rows[0]).toMatchObject({floor:736.99,cap:-0.01});
 const g=gate(state);
 expect([5,7,8,9].map(i=>g.checks[i]?.status)).toEqual(["fail","fail","conditional","pass"]);
 expect(g.canGenerate).toBe(false);
 expect(g.chainBrokenAt).toBe(null);
 const wb=new ExcelJS.Workbook();
 await wb.xlsx.load((await renderPack(state,"working")).bytes as never);
 expect(wb.getWorksheet("Internal exposure")?.getCell("E4").value).toBe(-0.01);
 expect(saveScenario(state,state.scenario,maker).exposureSnapshot).toBeUndefined();
});
it("rejects invalid, stale or unrelated balances and checks the floor for a budget",()=>{
 for(const change of [{asOf:"2026-12-06"},{issuerName:"Other"},{currency:"USD"},{issuer:{limit:1,used:-1}},{groupUsed:0.001}])
 expect(()=>saveExposure(s,{...x,...change},maker)).toThrow();
 const floor=saveScenario(s,{...s.scenario,amount:29000},maker);
 expect(exposureView(saveExposure(floor,x,maker))?.stress).toBe(28274);
 expect(()=>saveExposure(saveScenario(s,{...s.scenario,cap:230},maker),x,maker)).toThrow();
});

const capital={...x,postIssueShares:100000000,bankSharesBefore:999932,freeFloatShares:10000000,ownershipSource:"QA ownership schedule p.2"};
it("distinguishes one share either side of the ownership boundary",async()=>{
 const pass=saveExposure(s,capital,maker);
 const bad=saveExposure(s,{...capital,bankSharesBefore:999933,freeFloatShares:9999999},maker);
 expect(gate(pass).checks.slice(3,5).map(r=>r.status)).toEqual(["pass","pass"]);
 expect(gate(bad).checks.slice(3,5).map(r=>r.status)).toEqual(["fail","fail"]);
 expect(gate(pass).checks[4]?.actualValue).toContain("0.99999900%");
 expect(gate(pass).canGenerate).toBe(false);
 const wb=new ExcelJS.Workbook();
 await wb.xlsx.load((await renderPack(pass,"working")).bytes as never);
 expect(wb.getWorksheet("Internal exposure")?.getCell("E11").value).toBe(10000000);
});
it("checks larger allotments even when cash is higher at cap and rejects bad evidence",()=>{
 const larger=saveScenario(s,{...s.scenario,amount:29000},maker);
 expect(gate(saveExposure(larger,capital,maker)).checks[4]?.status).toBe("fail");
 for(const change of [{ownershipSource:null},{postIssueShares:1},{postIssueShares:null},{freeFloatShares:100000001},{bankSharesBefore:0.5}]){
  expect(()=>saveExposure(s,{...capital,...change},maker)).toThrow();
 }
 expect(gate(saveExposure(s,x,maker)).checks[4]?.status).toBe("manual_review");
});
it("does not compute margins or returns across financial years",()=>{
 const mixed=structuredClone(s);
 mixed.fields.find(f=>f.key==="pat_fy_latest_mn")!.record.period="FY2024";
 const flagged=metricsFor(mixed).filter(m=>m.exceptionStatus==="non_comparable_period");
 expect(flagged.length).toBeGreaterThanOrEqual(2);
 expect(flagged.every(m=>m.result===null)).toBe(true);
});
