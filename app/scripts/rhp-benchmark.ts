// Local regression runner. Pass a directory with cases.json mapping PDF basenames to legal names.
import fs from "node:fs";
import path from "node:path";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";
import {readNewRhp} from "../src/lib/ingestion/general";
import {createHash} from "node:crypto";
async function main(){
 const dir=process.argv[2]!;
 const cases:Record<string,string>=JSON.parse(fs.readFileSync(path.join(dir,"cases.json"),"utf8").replace(/^\uFEFF/,""));
 for(const [file,issuer] of Object.entries(cases)){
  const pdf=path.join(dir,path.basename(file));
  const hash=createHash("sha256").update(fs.readFileSync(pdf)).digest("hex");
  const cache=pdf+".pages.json";
  const previous=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache,"utf8")):null;
  const doc=previous?.sha256===hash?previous:await ingestPdf(pdf);
  if(doc!==previous)fs.writeFileSync(cache,JSON.stringify(doc));
  try{
   const state=readNewRhp(doc,"");
   if(state.issuerName.toLowerCase()!==issuer.toLowerCase())throw Error("Unexpected issuer");
   const found=Object.fromEntries(Object.entries(state.upload!.candidates).filter(([,v])=>v.value!==undefined));
   fs.writeFileSync(pdf+".proposals.json",JSON.stringify(found,null,2));
   console.log(file,doc.pageCount,Object.keys(found).length,"auto",state.fields.filter(f=>f.record.validationStatus==="verified").map(f=>f.key));
  }catch(e){console.error(file,String(e));process.exitCode=1}
 }
}
void main();
