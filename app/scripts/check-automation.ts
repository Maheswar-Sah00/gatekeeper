import fs from "node:fs";
import {readNewRhp} from "../src/lib/ingestion/general";
import {readUpload} from "../src/lib/ingestion/scan";
import {discover} from "../src/lib/ingestion/discovery";
import {parsePolicy} from "../src/lib/ingestion/investment-policy";
import assert from "node:assert/strict";
async function run(){
 const dir=process.argv[2]!;
 const cases=JSON.parse(fs.readFileSync(dir+"/cases.json","utf8").replace(/^\uFEFF/,""));
 for(const file of Object.keys(cases)){
 const doc=JSON.parse(fs.readFileSync(dir+"/"+file+".pages.json","utf8"));
 const s=readNewRhp(doc,"");
 assert.equal(s.issuerName.toLowerCase(),cases[file].toLowerCase());
 const checked=await discover(s);
 console.log(file,doc.pageCount,s.fields.filter(f=>f.record.validationStatus==="verified").length,s.exceptions.length,checked.discovery?.suggestions.map(e=>"book" in e?"anchor":[e.floor,e.cap,e.lot]),checked.discovery?.messages);
 }
 if(fs.existsSync(dir+"/scan.pdf")){
 const p=parsePolicy(await readUpload(fs.readFileSync(dir+"/scan.pdf"),"scan.pdf"));
 console.log(p.rules.length,p.warnings);
 assert(p.warnings.some(x=>x.includes("OCR")));
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
