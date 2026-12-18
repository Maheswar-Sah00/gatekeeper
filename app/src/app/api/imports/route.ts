import {scoped} from "@/lib/review-scope";
import {access} from "@/lib/access";
import {after} from "next/server";
import fs from "node:fs";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {uploadDir} from "@/lib/case/store";
import {importPacket} from "@/lib/ingestion/import-packet";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const root=()=>path.join(uploadDir(),"pending");
const limit=48*1024*1024+65536;
type Status={stage:string;id?:string;error?:string;reused?:boolean};
const queue=new Map<string,Promise<void>>();
let tail=Promise.resolve();
function file(job:string,ext:string){return path.join(root(),job+"."+ext)}
function write(job:string,s:Status){
 const tmp=file(job,"tmp");
 fs.writeFileSync(tmp,JSON.stringify(s),{mode:0o600});
 fs.renameSync(tmp,file(job,"json"));
}
function read(job:string):Status|null{
 if(!/^[a-f0-9]{48}$/.test(job)||!fs.existsSync(file(job,"json")))return null;
 return JSON.parse(fs.readFileSync(file(job,"json"),"utf8"));
}
async function processJob(job:string){
 const state=read(job);
 if(!state||state.id||state.error)return;
 try{
  const packet=fs.readFileSync(file(job,"body"));
  const split=packet.indexOf(10);
  const request=new Request("http://localhost/api/uploads",{method:"POST",headers:{"content-type":packet.subarray(0,split).toString()},body:new Uint8Array(packet.subarray(split+1))});
  const result=await importPacket(request,stage=>write(job,{stage}));
  const data=await result.json();
  write(job,{stage:result.ok?"Ready":"Stopped",...data});
 }catch{
  write(job,{stage:"Stopped",error:"Processing was interrupted. Check saved deals before submitting again."});
 }
 fs.rmSync(file(job,"body"),{force:true});
}
function schedule(job:string){
 if(queue.has(job))return;
 const run=tail.then(()=>processJob(job)).finally(()=>queue.delete(job));
 queue.set(job,run);
 tail=run.catch(()=>{});
 after(()=>run);
}
async function handlePOST(req:Request){
  const identity=access(req,"write");
  if(identity instanceof Response)return identity;

 const job=new URL(req.url).searchParams.get("job");
 if(job!==null){
  const state=read(job);
  if(!state)return Response.json({error:"Import expired. Check your saved deals."},{status:404});
  if(!state.id&&!state.error)schedule(job);
  return Response.json(state,{headers:{"Cache-Control":"no-store"}});
 }
 const type=req.headers.get("content-type")??"";
 const size=Number(req.headers.get("content-length"));
 if(!/^multipart\/form-data;\s*boundary=/i.test(type)||type.length>256||!size||size>limit)
  return Response.json({error:"Select files up to 48 MB combined."},{status:400});
 const bytes=Buffer.from(await req.arrayBuffer());
 if(bytes.length!==size)return Response.json({error:"Incomplete upload. Retry with the original files."},{status:400});
 fs.mkdirSync(root(),{recursive:true,mode:0o700});
 const key=randomBytes(24).toString("hex");
 // Retain interrupted packets for one day, never delete an active job.
 for(const name of fs.readdirSync(root())){
  if(!/^[a-f0-9]{48}\.(body|json|tmp)$/.test(name)||queue.has(name.slice(0,48)))continue;
  const f=path.join(root(),name);
  const stat=fs.statSync(f,{throwIfNoEntry:false});
  if(stat&&Date.now()-stat.mtimeMs>86400000)fs.rmSync(f,{force:true});
 }
 fs.writeFileSync(file(key,"body"),Buffer.concat([Buffer.from(type+"\n"),bytes]),{flag:"wx",mode:0o600});
 write(key,{stage:"Queued for review"});
 schedule(key);
 return Response.json({job:key},{status:202});
}

export const POST=scoped(handlePOST);
