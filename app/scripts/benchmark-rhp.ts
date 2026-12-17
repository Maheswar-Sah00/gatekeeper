import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {ingestPdf,type IngestedDocument} from "../src/lib/ingestion/pdf-pages";
import {readNewRhp} from "../src/lib/ingestion/general";

type Label={value?:string|number;absent?:boolean;pages?:number[]};
const args=process.argv.slice(2).filter(a=>a!=="--");
const folder=args.find(a=>!a.startsWith("--"));
const raw="../data/raw";
const inputs=["Milestone_RHP.pdf","Tonbo_RHP.pdf"].map(name=>path.join(raw,name));
if(folder)inputs.push(...fs.readdirSync(folder).filter(n=>n.endsWith(".pdf.pages.json")).sort().map(n=>path.join(folder,n)));
const seen=new Set<string>();
const report=["# IPO extraction benchmark","",
 "From app, run `node_modules/.bin/vite-node scripts/benchmark-rhp.ts -- PATH_TO_SAVED_PAGES --write`. Omit the folder to test only the two local RHP PDFs. Saved inputs must end in .pdf.pages.json. If an adjacent PDF exists its hash must agree with the recorded hash.",
 "",
 "Generic first-pass extraction only. No issuer hints, notices, manual edits or model calls. Verified means accepted by the parser. Counts measure field coverage, not accuracy. Optional statement rows vary by issuer. Missing rows outside the generated schema are not counted. These are development examples, not a blind holdout.",
 "",
 "| Source | Input | SHA-256 prefix | Pages | Fields | Verified | Flagged | Unavailable | Open exceptions |",
 "|---|---|---|---:|---:|---:|---:|---:|---:|"];
const notes:string[]=[];
const norm=(x:unknown)=>String(x).trim().toLowerCase().replace(/\s+/g," ");
for(const file of inputs){
 try{
  const saved=file.endsWith(".json");
  const d:IngestedDocument=saved?JSON.parse(fs.readFileSync(file,"utf8")):await ingestPdf(file);
  const pdf=file.replace(/\.pages\.json$/,"");
  if(saved&&fs.existsSync(pdf)&&createHash("sha256").update(fs.readFileSync(pdf)).digest("hex")!==d.sha256)throw Error("Mismatching PDF");
  if(!d.sha256||seen.has(d.sha256)||!d.pages.length||d.pageCount!==d.pages.length)throw Error("Incomplete or duplicate input");
  seen.add(d.sha256);
  const s=readNewRhp(d,"");
  const count=(status:string)=>s.fields.filter(f=>f.record.validationStatus===status).length;
  report.push(`| ${path.basename(pdf)} | ${saved?"saved pages":"PDF"} | ${d.sha256.slice(0,12)} | ${d.pages.length} | ${s.fields.length} | ${count("verified")} | ${count("flagged")} | ${count("unavailable")} | ${s.exceptions.filter(e=>!e.resolved).length} |`);
  if(d.sha256.startsWith("85e1fde8bb46")){
   const labels:Record<string,Label>=JSON.parse(fs.readFileSync("../data/answer-key/Tonbo_RHP.answer-key.json","utf8")).fields;
   const present=Object.entries(labels).filter(([,label])=>!label.absent);
   const selected=present.filter(([key])=>s.fields.some(f=>f.key===key&&f.record.validationStatus==="verified"));
   const correct=selected.filter(([key,label])=>norm(s.fields.find(f=>f.key===key)?.record.value)===norm(label.value));
   const cited=correct.filter(([key,label])=>s.fields.find(f=>f.key===key)?.record.pageOrSection.match(/\d+/g)?.some(v=>label.pages?.includes(Number(v))));
   const absent=Object.entries(labels).filter(([,label])=>label.absent);
   const errors=absent.filter(([key])=>s.fields.some(f=>f.key===key&&f.record.validationStatus==="verified"));
   notes.push("## Tonbo label check","",
    "Only Tonbo has a builder-labelled answer key. Exact values ignore case and whitespace. This check does not score semantic equivalents or unverified suggestions. Citation agreement requires at least one labelled page.",
    "",`- Verified value agreement among accepted labelled fields: ${correct.length}/${selected.length}.`,
    `- Correct verified values with matching pages across all findable labels: ${cited.length}/${present.length}.`,
    `- Incorrectly verified absent fields: ${errors.length}/${absent.length}.`,
    `- Accepted values differing from key: ${selected.filter(x=>!correct.includes(x)).map(x=>x[0]).join(", ")||"none"}.`,
    `- Matching values without a labelled page: ${correct.filter(x=>!cited.includes(x)).map(x=>x[0]).join(", ")||"none"}.`);
  }
 }catch(e){process.exitCode=1;notes.push(path.basename(file)+" failed: "+String(e))}
}
const result=[...report,"",...notes,""].join("\n");
console.log(result);
if(args.includes("--write")&&!process.exitCode)fs.writeFileSync("benchmark-results.md",result);
