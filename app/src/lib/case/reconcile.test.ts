import {it,expect} from "vitest";
import {readFileSync} from "node:fs";
import type {CaseState} from "./case";
import {reconcile} from "./reconcile";
import {exceptionsCsv} from "../templates/pack";
const seed=()=>JSON.parse(readFileSync("../data/processed/case-state.json","utf8")) as CaseState;
it("reproduces six disclosed ratios from the original Tonbo run",()=>{
 const rows=reconcile(seed());
 expect(rows.map(r=>r.result?.toFixed(2))).toEqual(["28.85","-22.69","13.75","9.75","0.03","0.74"]);
 expect(rows.every(r=>r.status==="Match")).toBe(true);
 expect(rows[4]?.a.value).toBe(177.8);
 expect(rows[5]?.a.value).toBe(774.31);
});
it("keeps corrections visible instead of forcing agreement",()=>{
 const s=seed();
 s.fields.find(f=>f.key==="pat_fy_latest_mn")!.record.value=600;
 expect(reconcile(s).filter(r=>r.status==="Mismatch")).toHaveLength(2);
 expect(exceptionsCsv(s)).toContain("ratio_check");
});
it("withholds stale and mismatched inputs and isolates other issuers",()=>{
 const s=seed();
 s.fields.find(f=>f.key==="pat_fy_latest_mn")!.record.period="FY2025";
 s.fields.find(f=>f.key==="net_worth_mn")!.record.unit="₹ crore";
 expect(reconcile(s).filter(r=>r.status==="Needs input")).toHaveLength(3);
 expect(reconcile({...s,issuerName:"Another Limited"})).toEqual([]);
});
