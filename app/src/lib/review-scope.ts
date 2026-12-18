import {AsyncLocalStorage} from "node:async_hooks";
import path from "node:path";
import fs from "node:fs";
const guest=new AsyncLocalStorage<string>();
export const isJudge=()=>!!guest.getStore();
export function reviewRoot(){
 const root=process.env.GATEKEEPER_REVIEW_DIR||path.resolve(process.cwd(),"../data/reviews");
 const id=guest.getStore();
 return id?path.join(root,"judges",id):root;
}
export function scoped(fn:(req:Request)=>Response|Promise<Response>){
 return async(req:Request)=>{
  if(process.env.GATEKEEPER_JUDGES!=="1"||req.headers.has("authorization"))return fn(req);
  const sid=req.headers.get("cookie")?.match(/(?:^|;\s*)gk_demo=([a-f0-9]{64})(?:;|$)/)?.[1];
  const deny=(error:string,status=403)=>Response.json({error},{status});
  if(!sid)return deny("Open the deal inbox to start a private demo session.");
  const url=new URL(req.url);
  if(req.method!=="GET"){
   const origin=req.headers.get("origin");
   if(!origin||origin!==(process.env.GATEKEEPER_ORIGIN||url.origin)||req.headers.get("sec-fetch-site")==="cross-site")return deny("Use the deal inbox.");
   if(url.pathname==="/api/stt")return deny("Dictation is disabled for visitors.");
  }
  return guest.run(sid,async()=>{
   const folder=reviewRoot();
   const uploads=path.join(folder,"uploads");
   if(url.searchParams.has("case")){
    const id=url.searchParams.get("case")!;
    if(!/^[a-f0-9]{64}$/.test(id)||!fs.existsSync(path.join(uploads,id+".json")))return deny("Open this case in its original browser session.",404);
   }
   if(req.method==="POST"&&["/api/imports","/api/uploads","/api/filings"].includes(url.pathname)&&!(url.pathname==="/api/imports"&&url.searchParams.has("job"))){
    const now=Date.now(),base=path.dirname(folder);
    fs.mkdirSync(base,{recursive:true});
    for(const d of fs.readdirSync(base,{withFileTypes:true})){
     if(d.isDirectory()&&/^[a-f0-9]{64}$/.test(d.name)&&d.name!==sid){
      const dir=path.join(base,d.name);
      if(now-fs.statSync(dir).mtimeMs>86400000)fs.rmSync(dir,{recursive:true,force:true});
     }
    }
    const stats=fs.statfsSync(base);
    if(stats.bavail*stats.bsize<110*1024*1024)return deny("Demo storage is low. Try a built-in example.",507);
    const stamp=path.join(base,"requests.json");
    const recent:{time:number;sid:string}[]=fs.existsSync(stamp)?JSON.parse(fs.readFileSync(stamp,"utf8")):[];
    const active=recent.filter(x=>now-x.time<3600000);
    if(active.length>=40||active.filter(x=>x.sid===sid).length>=8)return deny("Demo import limit reached. Try an example or return in an hour.",429);
    fs.writeFileSync(stamp,JSON.stringify([...active,{time:now,sid}]));
   }
   return fn(req);
  });
 };
}
