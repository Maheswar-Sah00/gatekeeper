// Run from app with npm run milestone. No model or network requests.
import {replayAllotment} from "../src/lib/ingestion/milestone-final";
import fs from "node:fs";
import path from "node:path";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";
import {extractMilestone} from "../src/lib/ingestion/milestone-extract";
import {milestoneFile} from "../src/lib/ingestion/milestone";
import {examples,attach} from "../src/lib/ingestion/evidence";
import {saveScenario,gate} from "../src/lib/case/case";
import {renderPack} from "../src/lib/templates/pack";
import {reconcile} from "../src/lib/case/reconcile";
async function main(){
 const start=Date.now();
 const doc=await ingestPdf(path.resolve("../data/raw",milestoneFile));
 const seed=extractMilestone(doc);
 const file=path.resolve("../data/processed/milestone-case.json");
 if(!fs.existsSync(file)||process.argv.includes("--refresh-seed"))fs.writeFileSync(file,JSON.stringify(seed,null,2)+"\n");
 const out=path.resolve("../data/reviews/milestone-replay");
 fs.mkdirSync(out,{recursive:true});
 const actor="Automated QA · no human approval";
 let s=seed;
 for(const notice of examples(seed).filter(e=>e.issuer===seed.issuerName)){
   s=attach(s,notice,actor,"Replay using public sources for a draft workflow test only.");
 }
 if(!s.filing||!s.anchorNotice)throw Error("Supporting evidence missing");
 const {floor,cap,lot,asOf}=s.filing;
 s=saveScenario(s,{floor,cap,lot,asOf,mode:"budget",amount:70000000,issuer:72000000,annual:200000000,
   exposure:180000000,group:100000000,source:"JM Financial price band p.1 · illustrative budget and limits"},actor);
 const replay=replayAllotment(s,actor);
 for(const kind of ["working","note","audit","exceptions"] as const){
  const post=await renderPack(replay,kind);
  fs.writeFileSync(path.join(out,"post-"+kind+"."+post.name.split(".").at(-1)),post.bytes);
  const f=await renderPack(s,kind);
  fs.writeFileSync(path.join(out,kind+"."+f.name.split(".").at(-1)),f.bytes);
 }
 console.log({pages:doc.pageCount,elapsedSeconds:(Date.now()-start)/1000,fields:seed.fields.length,
  initiallyPopulated:seed.fields.filter(f=>f.record.value!==null).length,remaining:s.exceptions.filter(e=>!e.resolved).map(e=>e.id),
  checks:reconcile(s).map(r=>[r.name,r.status]),approved:gate(s).canGenerate,out});
}
main().catch(e=>{console.error(e);process.exitCode=1});
