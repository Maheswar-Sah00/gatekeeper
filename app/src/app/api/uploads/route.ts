import {scoped,isJudge} from "@/lib/review-scope";
import {assistedProvider} from "@/lib/ingestion/groq";
import {access} from "@/lib/access";
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {uploadDir,uploadFile,loadCase} from "@/lib/case/store";
import {importPacket} from "@/lib/ingestion/import-packet";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function handleGET(req:Request){
  const identity=access(req,"read");
  if(identity instanceof Response)return identity;

 const q=new URL(req.url).searchParams;
 if(q.has("source")){
  const id=q.get("case")??"",hash=q.get("source")??"";
  if(!/^[a-f0-9]{64}$/.test(id)||!fs.existsSync(path.join(uploadDir(),id+".json")))return new Response(null,{status:404});
  const s=loadCase(id);
  if(![s.policy?.hash,s.anchorNotice?.hash,s.filing?.hash].includes(hash)||!fs.existsSync(uploadFile(hash)))return new Response(null,{status:404});
  const data=fs.readFileSync(uploadFile(hash));
  if(createHash("sha256").update(data).digest("hex")!==hash)return new Response(null,{status:409});
  return new Response(new Uint8Array(data),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=notice.pdf","Cache-Control":"no-store"}});
 }

 const ids=fs.existsSync(uploadDir())?fs.readdirSync(uploadDir()).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(n=>({id:n.slice(0,-5),updated:fs.statSync(path.join(uploadDir(),n)).mtimeMs})).sort((a,b)=>b.updated-a.updated).map(x=>x.id):[];
 return Response.json({ids,judge:isJudge(),assisted:assistedProvider()},{headers:{"Cache-Control":"no-store"}});
}
async function handlePOST(req:Request){
  const identity=access(req,"write");
  if(identity instanceof Response)return identity;
return importPacket(req)}

export const GET=scoped(handleGET);

export const POST=scoped(handlePOST);
