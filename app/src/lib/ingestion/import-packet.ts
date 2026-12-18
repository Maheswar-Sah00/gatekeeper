import {assistedProvider,groqReadings} from "./groq";
import {missingSpecs,proposeMissing} from "./assisted";
import {readUpload} from "@/lib/ingestion/scan";
import {discover} from "@/lib/ingestion/discovery";
import fs from "node:fs";
import path from "node:path";
import {appendEvent,verifyChain} from "@/lib/audit/audit-chain";
import {createHash,randomBytes} from "node:crypto";
import {uploadDir,uploadFile,loadCase,saveCase} from "@/lib/case/store";
import {applyBudget} from "@/lib/ingestion/packet";
import {attach,conflicts} from "@/lib/ingestion/evidence";
import {buildPacket} from "@/lib/ingestion/packet";
import {ReviewError} from "@/lib/case/case";


const max=48*1024*1024;
let active=false;
export async function importPacket(req:Request,progress:(stage:string)=>void=()=>{}){
 const fail=(error:string,status=422)=>Response.json({error},{status});
 if(active)return fail("An upload is running. Please retry shortly.",409);
 if(Number(req.headers.get("content-length"))>max+65536)return fail("Maximum file size is 48 MB.",413);
 active=true;
 try{
  const data=await req.formData().catch(()=>null);
  if(!data)return fail("The transfer was interrupted. Select your files again and retry.",400);
  const parent=data.get("reextract");
  if(parent!==null){
   if(typeof parent!=="string"||!/^[a-f0-9]{64}$/.test(parent)||data.has("pdf"))return fail("Select one saved case.");
   if(!fs.existsSync(path.join(uploadDir(),parent+".json"))||!fs.existsSync(uploadFile(parent)))return fail("Original case or PDF missing. Upload the original PDF again.",404);
   const old=loadCase(parent);
   const sourceHash=old.audit[0]?.action.match(/ SHA256 ([a-f0-9]{64})$/)?.[1];
   const bytes=fs.readFileSync(uploadFile(parent));
   if(verifyChain(old.audit)!==null||createHash("sha256").update(bytes).digest("hex")!==sourceHash)
    return fail("Source integrity check failed. Start a new review with the original PDF.",409);
   const doc=await readUpload(bytes,old.sourceFile);
   const id=randomBytes(32).toString("hex");
   const fresh=buildPacket([doc],old.issuerName,id).state;
   fresh.audit=appendEvent(fresh.audit,{actor:"System",timestamp:new Date().toISOString(),action:"Re-extracted saved RHP",beforeValue:parent,afterValue:id,reason:"New draft from the original RHP only. No prior decisions or attachments carried over."});
   const draft=await discover(fresh);
   fs.writeFileSync(uploadFile(id),bytes,{flag:"wx"});
   saveCase(draft);
   return Response.json({id,reused:false});
  }
  const files=data.getAll("pdf");
  const issuer=String(data.get("issuer")??"").trim();
  if(issuer.length>160)return fail("Issuer name must be 160 characters or fewer.");
  if(!files.length||files.length>5)return fail("Choose one RHP and up to four supporting files.");
  let total=0,plan:unknown;
  const input=new Map<string,{bytes:Buffer,name:string}>();
  for(const f of files){
   if(typeof f==="string"||!f.size||(total+=f.size)>max)return fail("Choose nonempty files up to 48 MB combined.");
   if(!/\.(pdf|json)$/i.test(f.name))return fail("Select PDF files and an optional JSON budget.");
   const bytes=Buffer.from(await f.arrayBuffer());
   const hash=createHash("sha256").update(bytes).digest("hex");
   if(input.has(hash))return fail("The same document appears twice. Remove one copy before uploading.");
   if(f.name.toLowerCase().endsWith(".json")){
    if(plan!==undefined||f.size>32768)return fail("Choose one budget file under 32 KB.");
    try{plan=JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""))}catch{return fail("Invalid budget JSON.")}
   }else if(!bytes.subarray(0,1024).includes("%PDF-"))return fail("Choose searchable PDFs or a budget JSON file.");
   const name=path.basename(f.name).replace(/[^A-Za-z0-9 ._()-]/g,"_").slice(-150);
   input.set(hash,{bytes,name:"Upload_"+name});
  }
  const pdfCount=files.length-Number(plan!==undefined);
  if(!pdfCount||pdfCount>4)return fail("Choose one RHP and up to three supporting PDFs.");
  const assisted=data.get("assisted")==="on";
  const provider=assistedProvider();
  if(assisted&&!provider)return fail("Assisted extraction is disabled. Retry with local extraction.");
  const hashes=[...input.keys()].sort();
  if(assisted)hashes.push(provider==="Groq"?"assisted-v5-Groq":"assisted-v2-"+provider);
  let id=hashes.length===1?hashes[0]!:createHash("sha256").update(hashes.join(":")).digest("hex");
  if(fs.existsSync(path.join(uploadDir(),id+".json"))){
   const old=loadCase(id);
   if(issuer&&old.issuerName.toLowerCase()!==issuer.toLowerCase())return fail("This PDF is already in your inbox under "+old.issuerName+".");
   return Response.json({id,reused:true});
  }
  const docs=[];
  for(const file of input.values())if(!file.name.toLowerCase().endsWith(".json")){
   progress("Reading PDF "+(docs.length+1)+" of "+pdfCount);
   try{docs.push(await readUpload(file.bytes,file.name))}
   catch{return fail("Could not read "+file.name.slice(7)+". Choose an unlocked, searchable PDF.")}
  }
  progress("Checking figures and matching documents");
  const {state:parsed,rhp}=buildPacket(docs,issuer,id);
  let review=parsed;
  if(assisted&&missingSpecs(parsed).length){
   progress("Checking missing figures with "+provider);
   const pages=provider==="Groq"?rhp.pages:rhp.pages.filter(p=>p.page<=4||/summary of (?:the )?offer|restated consolidated financial information|objects of the offer|basis for (?:the )?offer price|capital structure/i.test(p.text)).slice(0,18).map(p=>({page:p.page,text:p.text.slice(0,5500)}));
   try{
    const specs=missingSpecs(parsed);
    const readings=provider==="Groq"?await groqReadings(pages,specs):
     (await (await import("../extraction/extract-fields")).extractFields(pages,"Prospectus.pdf",specs,{maxTokens:6000})).proposals;
    review=proposeMissing(parsed,pages,readings);
    const added=specs.filter(f=>review.upload!.candidates[f.key]?.value!==undefined).length;
    review.upload!.assistance=provider+" · "+added+" new "+(added===1?"suggestion":"suggestions")+" from "+specs.length+" missing readings. "+(added?"Check each suggestion against its cited page.":"No additional quoted values passed verification.");
   }catch{
    // Keep the draft usable without caching an outage as a successful AI run.
    id=randomBytes(32).toString("hex");
    review.upload!.id=id;
    review.upload!.assistance=provider+" did not finish. Local extraction completed. Upload the same files to retry assisted extraction.";
    review.audit=appendEvent(review.audit,{actor:"System",action:"Local extraction fallback",reason:review.upload!.assistance,timestamp:new Date().toISOString()});
   }
  }
  progress("Looking for supporting notices");
  let s=await discover(review);
  if(plan!==undefined){
   const prices=s.discovery?.suggestions.filter(e=>!("book" in e))??[];
   const price=prices[0];
   if(!s.filing&&prices.length===1&&price&&price.method==="PDF text"&&price.owner==="Axis Capital"&&!conflicts(s,price).length)
    s=attach(s,price,"System","Calendar and issuer matched public notice for draft sizing only.");
   s=applyBudget(s,plan,new Date().toISOString());
  }
  progress("Saving the review");
  fs.mkdirSync(uploadDir(),{recursive:true});
  if(!fs.existsSync(uploadFile(id)))fs.writeFileSync(uploadFile(id),input.get(rhp.sha256)!.bytes,{flag:"wx"});
  for(const d of docs)if(d!==rhp&&!fs.existsSync(uploadFile(d.sha256)))fs.writeFileSync(uploadFile(d.sha256),input.get(d.sha256)!.bytes,{flag:"wx"});
  saveCase(s);
  return Response.json({id,reused:false});
 }catch(e){
  if(e instanceof ReviewError)return fail(e.message);
  if(e instanceof Error&&"code" in e&&["ENOSPC","EPERM","EACCES","EROFS","EBUSY"].includes(String(e.code)))return fail("Could not save the review. Check disk space and write access to the review folder.",500);
  const msg=e instanceof Error?e.message:"";
  return fail(/^(Enter the legal|No readable)/.test(msg)?msg:"Unable to import this PDF. Check that it is searchable and unlocked.");
 }finally{active=false}
}
