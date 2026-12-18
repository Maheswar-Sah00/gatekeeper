import {scoped} from "@/lib/review-scope";
import {access} from "@/lib/access";
import {independentCheck} from "@/lib/templates/independent";
import {replayAllotment} from "@/lib/ingestion/milestone-final";
import {isMilestone} from "@/lib/ingestion/milestone";
import {gate} from "@/lib/case/case";
import {caseKey} from "@/lib/case/store";
import { loadCase,priorCase,replayTimestamp } from "@/lib/case/store";
import { renderPack, type Kind } from "@/lib/templates/pack";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function handleGET(req:Request){
  const identity=access(req,"read");
  if(identity instanceof Response)return identity;

  const q=new URL(req.url).searchParams, kind=q.get("kind") as Kind|"bundle";
  if(!["bundle","note","audit","exceptions","working"].includes(kind)) return new Response("Invalid format",{status:400});
  const current=loadCase(caseKey(req)), history=q.get("history");
  const s=history && current.audit.some(e=>e.hash===history)?priorCase(history):history?null:current;
  if(!s||s.upload?.id!==current.upload?.id)return new Response("Unknown revision",{status:404});
  if(history)s.approval=null;
  if(q.has("revision") && q.get("revision")!==s.audit.at(-1)?.hash) return new Response("Case changed. Refresh before downloading.",{status:409});
  const post=q.get("stage")==="allotment";
  if(post&&(!isMilestone(s)||history||!s.filing||!s.anchorNotice||gate(s).chainBrokenAt!==null||
   !["fresh_issue_shares","ofs_shares","promoter_holding_post_pct"].every(k=>s.exceptions.some(e=>e.id==="EXC-"+k&&!e.resolved))))
    return new Response("Use the original bid case with both notices and unresolved allotment fields.",{status:422});
  let f, parity="not-applicable";
  try{
    const snapshot=post?replayAllotment(s,"Retrospective replay · no human approval",replayTimestamp(s)):s;
    if(kind==="bundle"){
      const {default:JSZip}=await import("jszip");
      const zip=new JSZip();
      let name="";
      for(const part of ["working","note","exceptions","audit"] as const){
        const file=await renderPack(snapshot,part);
        if(part==="working"){
          parity=await independentCheck(file.bytes);

        }
        zip.file(file.name,file.bytes);
        if(part==="working")name=file.name.replace("IPO_Working_","Gatekeeper_").replace(".xlsx",".zip");
      }
      f={name,type:"application/zip",bytes:await zip.generateAsync({type:"uint8array",comment:"Local checks passed. Independent LibreOffice check - "+parity})};
    }else{
      f=await renderPack(snapshot,kind);
      if(kind==="working")parity=await independentCheck(f.bytes);
    }
  }
  catch(error){
    if(error instanceof Error&&error.message==="Independent check unavailable")
      return new Response("Excel export paused. The configured LibreOffice check could not finish. Verify the server installation and retry.",{status:503,headers:{"Content-Type":"text/plain"}});
    if(error instanceof Error&&/^(Workbook withheld|Formula check failed)/.test(error.message))
      return new Response("Excel export paused. Recalculation did not match the saved values. Review the inputs and bid sizing before retrying.",{status:422,headers:{"Content-Type":"text/plain"}});
    throw error;
  }
  return new Response(new Uint8Array(f.bytes),{headers:{"X-Calc-Parity":parity,"Content-Type":f.type,"Content-Disposition":'attachment; filename="'+f.name+'"',"Cache-Control":"private, no-store"}});
}

export const GET=scoped(handleGET);
