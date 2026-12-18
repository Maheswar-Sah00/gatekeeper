import {scoped} from "@/lib/review-scope";
import {access} from "@/lib/access";
import path from "node:path";
import {loadExtraction} from "@/lib/case/case-from-extraction";
import {checkCitation} from "@/lib/extraction/verify-citation";
import {ingestPdf} from "@/lib/ingestion/pdf-pages";
import {milestoneHash,milestoneFile} from "@/lib/ingestion/milestone";
import {extractMilestone} from "@/lib/ingestion/milestone-extract";
export const runtime="nodejs";
let busy=false;

async function handlePOST(req:Request){
  const identity=access(req,"write");
  if(identity instanceof Response)return identity;

 const problem=(error:string,status=422)=>Response.json({error},{status});
 if(!req.headers.get("content-type")?.startsWith("application/json"))return problem("Use a JSON request.",415);
 const body=await req.json().catch(()=>null);
 const tonbo=loadExtraction();
 const ms=body?.issuer==="milestone";
 if(!ms&&body?.issuer!=="tonbo")return problem("Choose a supported case.");
 const expected=ms?milestoneHash:tonbo?.sha256;
 if(!expected||body.hash&&body.hash!==expected)return problem("This file does not match the selected RHP edition. No case was changed.");
 if(busy)return problem("An RHP check is already running.",409);
 busy=true;
 try{
  const file=ms?milestoneFile:"Tonbo_RHP.pdf";
  const d=await ingestPdf(path.resolve("../data/raw",file));
  if(d.sha256!==expected)return problem("Stored file does not match the indexed edition.",409);
  const fields=ms?extractMilestone(d).fields.map(f=>({key:f.key,status:f.record.validationStatus,page:f.record.pageOrSection})):
   tonbo!.proposals.map(p=>({key:p.key,status:checkCitation(d.pages,p),page:p.page}));
  return Response.json({file,sha256:d.sha256,checkedAt:d.ingestedAt,pages:d.pageCount,lowTextPages:d.needsOcr,
   method:ms?"Fresh PDF extraction":"Fresh PDF text checked against saved model proposals",fields,
   verified:fields.filter(f=>f.status==="verified").length},{headers:{"Cache-Control":"no-store"}});
 }catch{return problem("Could not validate this edition. Check the local source PDF.",500)}
 finally{busy=false}
}

export const POST=scoped(handlePOST);
