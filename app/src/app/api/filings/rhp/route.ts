import {scoped} from "@/lib/review-scope";
import {access} from "@/lib/access";
import {sourcePath,caseKey} from "@/lib/case/store";
import path from "node:path";
import {renderPdfPages} from "@/lib/ingestion/ocr";
import {rhpChecks} from "@/lib/ingestion/evidence";
import {loadCase} from "@/lib/case/store";
import {isMilestone} from "@/lib/ingestion/milestone";
import {isTonbo} from "@/lib/ingestion/terms";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function handleGET(req:Request){
  const identity=access(req,"read");
  if(identity instanceof Response)return identity;

 const page=Number(new URL(req.url).searchParams.get("page"));
 const s=loadCase(caseKey(req));
 const allowed=s.upload?Number.isInteger(page)&&page>=1&&page<=s.upload.pages:isMilestone(s)?[146,413].includes(page):isTonbo(s)&&([1,129,397,432,437].includes(page)||rhpChecks.some(c=>c.page===page));
 if(!allowed)return new Response("No such page",{status:404});
 const [view]=await renderPdfPages(sourcePath(s),[page],1.7);
 if(!view)return new Response("Page unavailable",{status:404});
 return new Response(new Uint8Array(view.png),{headers:{"Content-Type":"image/png","Cache-Control":"private, max-age=3600"}});
}

export const GET=scoped(handleGET);
