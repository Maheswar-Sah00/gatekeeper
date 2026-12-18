import {scoped,reviewRoot} from "@/lib/review-scope";
import {access} from "@/lib/access";
import {caseKey} from "@/lib/case/store";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadCase,saveCase } from "@/lib/case/store";
import { ingestPdf } from "@/lib/ingestion/pdf-pages";
import { ocrPdfPages } from "@/lib/ingestion/ocr";
import { extractTerms } from "@/lib/ingestion/terms";
import { extractAnchor } from "@/lib/ingestion/anchor";
import { attach,type Evidence } from "@/lib/ingestion/evidence";
import { z } from "zod";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const directory=()=>path.join(reviewRoot(),"filings");
const sha=(x:Buffer|string)=>createHash("sha256").update(x).digest("hex");
const problem=(error:string,status=422)=>Response.json({error},{status});
const safe=(v:string|null)=>v && /^[a-f0-9]{64}$/.test(v);
function lookup(id:string){
 if(!safe(id))throw Error("Invalid reference.");
 const raw=fs.readFileSync(path.join(directory(),id+".json"),"utf8");
 if(sha(raw)!==id)throw Error("Document record changed. Please import again.");
 const evidence=JSON.parse(raw) as Evidence;
 const pdf=fs.readFileSync(path.join(directory(),evidence.hash+".pdf"));
 if(sha(pdf)!==evidence.hash)throw Error("Document changed. Please import again.");
 return {pdf,evidence};
}
async function handleGET(req:Request){
  const identity=access(req,"read");
  if(identity instanceof Response)return identity;

 try {
  const {pdf}=lookup(new URL(req.url).searchParams.get("id")??"");
  return new Response(new Uint8Array(pdf),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=notice.pdf","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return problem("Notice unavailable.",404)}
}
async function handlePOST(req:Request){
  const identity=access(req,"write");
  if(identity instanceof Response)return identity;

 try{
  if(Number(req.headers.get("content-length"))>13*1024*1024)return problem("Maximum file size is 12 MB.",413);
  if(req.headers.get("content-type")?.includes("application/json")){
   const {id,reviewer,rationale,revision}=await req.json();
   const s=loadCase(caseKey(req));
   if(s.audit.at(-1)?.hash!==revision)return problem("Case changed. Refresh before attaching.",409);
   const {evidence}=lookup(id);
   saveCase(attach(s,evidence,identity?.name??reviewer,rationale));
   return Response.json({ok:true});
  }
  const form=await req.formData();
  const file=form.get("file"), asOf=String(form.get("asOf")),kind=form.get("kind");
  if(!(file instanceof File)||file.size>12*1024*1024||!["terms","anchor"].includes(String(kind)))return problem("Choose a notice PDF under 12 MB.");
  if(!z.string().date().safeParse(asOf).success||asOf>new Date().toISOString().slice(0,10))return problem("Choose a valid past or current issue date.");
  const data=Buffer.from(await file.arrayBuffer());
  if(!data.subarray(0,5).equals(Buffer.from("%PDF-")))return problem("Expected a PDF file.");
  const hash=sha(data), issuer=loadCase(caseKey(req)).issuerName;
  fs.mkdirSync(directory(),{recursive:true});
  const target=path.join(directory(),hash+".pdf");
  if(!fs.existsSync(target))fs.writeFileSync(target,data,{flag:"wx"});
  if(sha(fs.readFileSync(target))!==hash)return problem("Stored document failed integrity check.");
  const doc=await ingestPdf(target,file.name);
  if(!doc.pageCount||doc.pageCount>25)return problem("Use a notice of 1–25 pages.");
  if(doc.needsOcr.length>8)return problem("Use a smaller scan with up to eight image pages.");
  if(doc.needsOcr.length){
    if(!fs.existsSync(path.resolve(process.cwd(),".ocr-cache/eng.traineddata")))return problem("Local English OCR data required.");
    for(const n of doc.needsOcr){
      const [ocr]=await ocrPdfPages(target,[n],{scale:1.8});
      if(!ocr || ocr.ocrConfidence<70)return problem("OCR confidence too low on page "+n+". Use a clearer scan.");
      doc.pages[n-1]=ocr;
    }
  }
  const dateText=doc.pages[0]?.text.match(/date\s*:\s*([a-z]+)\s+(\d{1,2})\s*,\s*(20\d{2})/i);
  if(dateText && kind==="anchor"){
    const parsed=Date.parse(dateText[1]+" "+dateText[2]+", "+dateText[3]+" UTC");
    if(!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10)!==asOf)return problem("Notice date differs from the anchor letter.");
  }
  const owner=String(form.get("owner")??"").trim();
  if(owner.length<2||owner.length>120)return problem("Include the issuing organization.");
  const meta={issuer,name:path.basename(file.name).slice(0,140),owner,asOf,ingestedAt:doc.ingestedAt,hash,pages:doc.pageCount};
  const method=doc.needsOcr.length?"Local OCR · pages "+doc.needsOcr.join(", "):"PDF text";
  const evidence:Evidence=kind==="terms"?{...meta,...extractTerms(doc.pages,issuer),method}:{...meta,method,book:extractAnchor(doc.pages,issuer)};
  const raw=JSON.stringify(evidence), id=sha(raw);
  fs.writeFileSync(path.join(directory(),id+".json"),raw,{flag:"wx"});
  return Response.json({id,evidence});
 }catch(e){return problem(e instanceof Error&&!/([A-Z]:[\\/]|ENOENT|EPERM|EACCES)/i.test(e.message)?e.message.slice(0,240):"Could not process this notice. Check the file and try again.")}
}

export const GET=scoped(handleGET);

export const POST=scoped(handlePOST);
