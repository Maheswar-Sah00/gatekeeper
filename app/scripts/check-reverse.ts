import fs from "node:fs";
import path from "node:path";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";
import {buildPacket} from "../src/lib/ingestion/packet";
import {metricsFor,gate} from "../src/lib/case/case";
import {renderPack} from "../src/lib/templates/pack";
async function run(){
 const dir=process.argv[2]!;
 const files=fs.readdirSync(dir).reverse().map(f=>path.join(dir,f));
 const docs=await Promise.all(files.filter(f=>f.endsWith(".pdf")).map(f=>ingestPdf(f,"Upload_"+path.basename(f))));
 const file=files.find(f=>f.endsWith(".json"));
 const {state:s}=buildPacket(docs,"","a".repeat(64),file?JSON.parse(fs.readFileSync(file,"utf8")):undefined);
 console.log(gate(s).checks.slice(10).map(c=>[c.rule,c.status,c.actualValue])); console.log(s.issuerName,s.fields.filter(f=>f.record.value!==null).map(f=>[f.key,f.record.value]),s.exceptions.filter(e=>!e.resolved).map(e=>e.id));
 console.log(metricsFor(s).map(m=>[m.metric,m.result]),gate(s).reason);
 for(const kind of ["working","note","exceptions","audit"] as const){
  const pack=await renderPack(s,kind);
  console.log(pack.name,pack.bytes.length);
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
