import ExcelJS from "exceljs";
import path from "node:path";
import fs from "node:fs";
import {renderPack} from "../src/lib/templates/pack";
import {verifyFormulas} from "../src/lib/templates/verify-formulas";
import {readNewRhp} from "../src/lib/ingestion/general";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";
import {buildPacket} from "../src/lib/ingestion/packet";
import type {CaseState} from "../src/lib/case/case";
import {createHash} from "node:crypto";
const read=(p:string)=>JSON.parse(fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""));
async function run(){
 const folder=process.argv[2]!,out=process.argv[3]!;
 const cases:Record<string,CaseState>={Tonbo:read("../data/processed/case-state.json"),Milestone:read("../data/processed/milestone-case.json")};
 for(const f of Object.keys(read(path.join(folder,"cases.json")))){
  const file=path.join(folder,path.basename(f));
  const doc=read(file+".pages.json");
  if(doc.sha256!==createHash("sha256").update(fs.readFileSync(file)).digest("hex"))throw Error("Stale PDF cache");
  cases[path.parse(f).name]=readNewRhp(doc,"");
 }
 const packet=path.join(folder,"five");
 const files=fs.readdirSync(packet).map(f=>path.join(packet,f));
 const docs=await Promise.all(files.filter(f=>f.endsWith(".pdf")).map(f=>ingestPdf(f)));
 cases.Veyora=buildPacket(docs,"","a".repeat(64),read(files.find(f=>f.endsWith(".json"))!)).state;
 fs.mkdirSync(out,{recursive:true});
 for(const [id,s] of Object.entries(cases)){
  const result=await renderPack(s,"working");
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(result.bytes.buffer);
  const checks=verifyFormulas(wb);
  if(checks.some(c=>!c.passed)||checks.length!==wb.getWorksheet("Formula verification")!.rowCount-3)throw Error("Round-trip failed "+id);
  fs.writeFileSync(path.join(out,id+".xlsx"),result.bytes);
  console.log(id,checks.length,"matched",s.fields.length,"fields");
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
