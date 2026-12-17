// Offline comparison of the original saved case with FY2026 RHP disclosures.
import fs from "node:fs";
import path from "node:path";
import {reconcile,basisNote} from "../src/lib/case/reconcile";
import type {CaseState} from "../src/lib/case/case";

const dir=path.resolve(__dirname,"../../data/processed");
const s=JSON.parse(fs.readFileSync(path.join(dir,"case-state.json"),"utf8")) as CaseState;
const rows=reconcile(s);
if(!rows.length)throw Error("Unsupported filing. No comparison published.");
const same=rows.filter(r=>r.status==="Match").length;
const report={basisNote,rows,same,needsInput:rows.filter(r=>r.status==="Needs input").length,wrong:rows.filter(r=>r.status==="Mismatch").length};
console.table(rows.map(({name,result,reported,page,status})=>({name,calculated:result?.toFixed(2),reported,page,status})));
fs.writeFileSync(path.join(dir,"ratio-reconciliation.json"),JSON.stringify(report,null,2)+"\n");
if(same!==rows.length)process.exitCode=1;
