import {reviewRoot} from "../review-scope";
// File-backed store for the single demo case (server only).
import fs from "node:fs";
import path from "node:path";
import type { CaseState } from "./case";
import { caseFromExtraction, loadExtraction, PROCESSED_DIR } from "./case-from-extraction";
import { sampleCase } from "./sample-case";

export const uploadDir=()=>path.join(reviewRoot(),"uploads");
export function caseKey(req:Request):boolean|string{
 const q=new URL(req.url).searchParams;
 if(!q.has("case"))return q.get("issuer")==="milestone";
 const id=q.get("case")!;
 if(!/^[a-f0-9]{64}$/.test(id)||!fs.existsSync(path.join(uploadDir(),id+".json")))throw Error("Unknown upload");
 return id;
}
export function uploadFile(id:string){
 if(!/^[a-f0-9]{64}$/.test(id))throw Error("Invalid PDF identifier");
 return path.join(uploadDir(),id+".pdf");
}
export function sourcePath(s:CaseState){
 return s.upload?uploadFile(s.upload.id):path.resolve(process.cwd(),"../data/raw",s.sourceFile);
}
const fileFor=(ms:boolean)=>path.join(reviewRoot(),ms?"milestone.json":"current.json");
const seedFor=(ms:boolean)=>ms?path.join(PROCESSED_DIR,"milestone-case.json"):SEED;
const SEED = path.join(PROCESSED_DIR, "case-state.json");
function archive(s:CaseState){
  const hash=s.audit.at(-1)?.hash;
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw Error("Invalid review revision.");
  fs.mkdirSync(reviewRoot(),{recursive:true});
  const file=path.join(reviewRoot(),hash+".json");
  if (!fs.existsSync(file)) fs.writeFileSync(file,JSON.stringify(s),{flag:"wx"});
}
export function priorCase(hash:string){
  if(!/^[a-f0-9]{64}$/.test(hash)) return null;
  const file=path.join(reviewRoot(),hash+".json");
  if(!fs.existsSync(file))return null;
  const prior=JSON.parse(fs.readFileSync(file,"utf8")) as CaseState;
  return prior.audit.at(-1)?.hash===hash?prior:null;
}

export function freshCase(): CaseState {
  const x = loadExtraction();
  return x ? caseFromExtraction(x) : sampleCase();
}

export function loadCase(ms:boolean|string=false): CaseState {
  if(typeof ms==="string"){
    uploadFile(ms);
    const state=JSON.parse(fs.readFileSync(path.join(uploadDir(),ms+".json"),"utf8")) as CaseState;
    if(state.upload?.id!==ms)throw Error("Upload mismatch");
    return state;
  }
  const FILE=fileFor(ms);
  if(ms)return JSON.parse(fs.readFileSync(fs.existsSync(FILE)?FILE:seedFor(true),"utf8")) as CaseState;
  if (fs.existsSync(FILE)) return JSON.parse(fs.readFileSync(FILE, "utf8")) as CaseState;
  if(fs.existsSync(SEED))return JSON.parse(fs.readFileSync(SEED,"utf8")) as CaseState;
  const s = freshCase();
  saveCase(s);
  return s;
}

export function saveCase(s: CaseState) {
  const ms=s.sourceFile==="Milestone_RHP.pdf";
  if(s.upload)uploadFile(s.upload.id);
  const FILE=s.upload?path.join(uploadDir(),s.upload.id+".json"):fileFor(ms);
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const previous = fs.existsSync(FILE) ? FILE : seedFor(ms);
  if((!s.upload||fs.existsSync(FILE))&&fs.existsSync(previous)) archive(JSON.parse(fs.readFileSync(previous,"utf8")) as CaseState);
  const tmp = FILE+"."+process.pid+".tmp";
  fs.writeFileSync(tmp, JSON.stringify(s, null, 1));
  fs.renameSync(tmp, FILE);
}

// Each retrospective pack shares the first export time across all four files.
export function replayTimestamp(s:CaseState){
 const hash=s.audit.at(-1)?.hash;
 if(!hash||!/^[a-f0-9]{64}$/.test(hash))throw Error("Invalid source revision");
 fs.mkdirSync(reviewRoot(),{recursive:true});
 const file=path.join(reviewRoot(),"allotment-"+hash+".time");
 if(!fs.existsSync(file))fs.writeFileSync(file,new Date().toISOString(),{flag:"wx"});
 return new Date(fs.readFileSync(file,"utf8")).toISOString();
}
