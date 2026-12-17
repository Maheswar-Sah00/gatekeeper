import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {statementCapacity} from "../src/lib/ingestion/statements";
import {readNewRhp} from "../src/lib/ingestion/general";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";

// Coverage before external notices or analyst review. No model calls.
async function run(){
 const root=path.resolve(process.argv[2]!);
 const cases=JSON.parse(fs.readFileSync(path.join(root,"cases.json"),"utf8").replace(/^\uFEFF/,""));
 const results=[];
 for(const [file,issuer] of Object.entries(cases)){
  const pdf=path.join(root,path.basename(file));
  const hash=createHash("sha256").update(fs.readFileSync(pdf)).digest("hex");
  const cache=pdf+".pages.json";
  const cached=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache,"utf8")):null;
  const doc=cached?.sha256===hash?cached:await ingestPdf(pdf);
  const s=readNewRhp(doc,"");
  if(s.issuerName.toLowerCase()!==String(issuer).toLowerCase())throw Error("Unexpected issuer for "+file);
  const buckets={automatic:[] as string[],proposed:[] as string[],conflict:[] as string[],missing:[] as string[]};
  for(const f of s.fields){
   const c=s.upload!.candidates[f.key];
   const group=f.record.validationStatus==="verified"?"automatic":c?.alternatives?"conflict":c?.value!==undefined?"proposed":"missing";
   buckets[group].push(f.key);
  }
  const missingHistory=statementCapacity-s.fields.filter(f=>f.key.startsWith("statement_")).length;
  const missingIdentity=["issuer_cin","rhp_date"].filter(k=>!s.fields.some(f=>f.key===k));
  const absent=missingHistory+missingIdentity.length+buckets.missing.length;
  console.log(file,"automatic",buckets.automatic.length,"proposed",buckets.proposed.length,"disputed",buckets.conflict.length,"absent",absent);
  results.push({issuer,hash,missingHistory,missingIdentity,absent,capacity:s.fields.length+missingHistory+missingIdentity.length,fields:s.fields.length,...buckets});
 }
 if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(results,null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1});
