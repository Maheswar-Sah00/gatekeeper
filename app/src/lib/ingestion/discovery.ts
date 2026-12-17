import {createHash} from "node:crypto";
import {appendEvent} from "../audit/audit-chain";
import type {CaseState} from "../case/case";
import {readPdfBuffer} from "./pdf-pages";
import milestone from "./milestone-sources.json";
import {extractTerms,tonboNotice} from "./terms";
import {extractAnchor} from "./anchor";
import type {Evidence} from "./evidence";
import letters from "./letters.json";

const origin="https://www.axiscapital.co.in";
const index=origin+"/offer-documents";
const normalize=(s:string)=>s.trim().toLowerCase().replace(/&amp;/g,"&").replace(/\bltd\.?$/,"limited").replace(/[^\p{L}\p{N}&]+/gu," ").trim();

function calendar(raw:string){
 const parts=raw.toLowerCase().replace(/,/g," ").trim().split(/\s+/);
 const [month,day]=Number(parts[0])?[parts[1],parts[0]]:[parts[0],parts[1]];
 const months="january february march april may june july august september october november december".split(" ");
 const m=months.findIndex(name=>name===month||name.slice(0,3)===month);
 if(m<0||parts.length!==3)return;
 // Avoid silently rolling impossible dates into the next month.
 const d=new Date(Date.UTC(Number(parts[2]),m,Number(day)));
 return d.getUTCMonth()===m&&d.getUTCDate()===Number(day)?d.toISOString().slice(0,10):undefined;
}
export function noticeCalendar(text:string,kind:"price"|"anchor",expected:string,today:string){
 const dates=Array.from(text.matchAll(/\bdate\s*:\s*([a-z]+ \d{1,2}\s*,?\s*20\d\d|\d{1,2} [a-z]+ 20\d\d)\b/gi),m=>calendar(m[1]!));
 const issued=dates[0];
 if(!expected||!issued||issued>today||dates.some(d=>d!==issued))return;
 if(kind==="anchor")return issued===expected?issued:undefined;
 const openings=Array.from(text.matchAll(/bid\s*\/\s*(?:offer|issue) opens on\s*:?\s*(?:\(\d\)\s*)?(?:[a-z ]+,\s*)?([a-z]+ \d{1,2}\s*,?\s*20\d\d|\d{1,2} [a-z]+ 20\d\d)\b/gi),m=>calendar(m[1]!));
 if(!openings.length||openings.some(d=>d!==expected)||issued>expected||Date.parse(expected)-Date.parse(issued)>31*86400000)return;
 return issued;
}
type Link={kind:"price"|"anchor"|"amendment"|"basis of allotment"|"prospectus"|"basis of offer price";url:string};
export type Discovery={checked:string;links:Link[];suggestions:Evidence[];messages:string[]};
export function findLinks(html:string,issuer:string):Link[]{
 const links=new Map<string,Link>();
 for(const section of html.split(/<h2\b/i)){
  const title=section.match(/<button\b[^>]*>\s*([^<>]+?)\s*<\/button>/i)?.[1];
  if(!normalize(issuer)||!title||normalize(title.trim())!==normalize(issuer))continue;
  for(const [,href] of section.matchAll(/(?:^|\s)href\s*=\s*["']((?:https:\/\/www\.axiscapital\.co\.in\/|\/?)(?:public\/)?contents\/[^"'<>]+\.pdf)["']/gi)){
   try{
    const url=new URL(href!,origin);
    if(url.origin!==origin||!/^\/(?:public\/)?contents\/[^/]+\.pdf$/i.test(url.pathname)||url.search||url.hash)continue;
    if(/%2f|%5c|%25/i.test(url.pathname))continue;
    const text=decodeURIComponent(url.pathname).replace(/[_-]/g," ");
    const kind=/addendum|corrigendum|amendment|revision|revised/i.test(text)?"amendment":/price\s*band/i.test(text)?"price":/anchor.*(?:allocat|intimat|letter)|(?:allocat|intimat).*anchor/i.test(text)?"anchor":
      /\bbasis (?:of|for) allotment\b/i.test(text)?"basis of allotment":
      /\bbasis (?:of|for) offer price\b/i.test(text)?"basis of offer price":
      /\bprospectus\b/i.test(text)&&!/\b(?:draft|abridged|red herring|preliminary)\b/i.test(text)?"prospectus":null;
    if(kind)links.set(url.href,{kind,url:url.href});
   }catch{continue}
  }
 }
 return [...links.values()];
}
const cache=new Map<string,{at:number;bytes:Buffer}>();
async function fetchLimited(url:string,max:number){
 const item=cache.get(url);
 if(url!==index&&item&&Date.now()-item.at<6*3600000)return item.bytes;
 const res=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(9000),cache:"no-store"});
 if(!res.ok||!res.body||Number(res.headers.get("content-length"))>max)throw Error("Unavailable source");
 const reader=res.body.getReader(),chunks:Buffer[]=[];
 let total=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  total+=value.length;
  if(total>max){await reader.cancel();throw Error("File too large")}
  chunks.push(Buffer.from(value));
 }
 const bytes=Buffer.concat(chunks);
 if(url===index)return bytes;
 if(cache.size>=6)cache.delete(cache.keys().next().value!);
 cache.set(url,{at:Date.now(),bytes});
 return bytes;
}
export async function discover(s:CaseState,read=fetchLimited):Promise<CaseState>{
 if(!s.upload||s.upload.simulation||s.isSample||s.approval)return s;
 const report:Discovery={checked:new Date().toISOString(),links:[],suggestions:[],messages:[]};
 const date=(k:string)=>String(s.fields.find(f=>f.key===k&&f.record.validationStatus==="verified")?.record.value??"");
 const anchor=date("anchor_bid_date"),open=date("bid_open_date");
 const original=s.audit[0]?.action.split(" SHA256 ").at(-1);
 const cached=original==="ba640db1dd8af8f2dc368fb75d9963a16fc300aca2109e19df62a75ef4796285"?milestone.terms:
  original==="85e1fde8bb467bb48ef2ef63f771bee0992ab0f916e91a63c911a036ec6533bf"?tonboNotice("Tonbo Imaging India Limited"):undefined;
 const known=cached&&normalize(cached.issuer)===normalize(s.issuerName)?cached:undefined;
 if(known&&!s.filing&&known.asOf<=report.checked.slice(0,10)&&(!open||known.asOf<=open))report.suggestions.push({...known,issuer:s.issuerName});
 const local=letters.find(l=>normalize(l.issuer)===normalize(s.issuerName)&&(l.asOf===anchor||!!known&&!anchor));
 if(local&&!s.anchorNotice&&local.asOf<=report.checked.slice(0,10)&&(!open||local.asOf<open))report.suggestions.push({...local,issuer:s.issuerName});
 try{
  report.links=findLinks((await read(index,3000000)).toString("utf8"),s.issuerName);
  if(report.links.some(l=>l.kind==="amendment")){
   report.messages.push("An amendment is listed. Compare the linked documents before using any terms.");
   report.suggestions=[];
   if(known?.url&&!report.links.some(l=>l.url===known.url))report.links.push({kind:"price",url:known.url});
  }else for(const kind of ["price","anchor"] as const){
   if(kind==="price"?s.filing||known:s.anchorNotice||local)continue;
   const matches=report.links.filter(l=>l.kind===kind);
   if(matches.length>1){report.messages.push("Multiple "+kind+" documents. Select the applicable version manually.");continue}
   const link=matches[0];
   if(!link)continue;
   if(!(kind==="anchor"?anchor:open)){
    report.messages.push("Confirm the "+(kind==="anchor"?"anchor bid":"bid opening")+" date under Needs you, then check public notices again.");
    continue;
   }
   try{
    const bytes=await read(link.url,12*1024*1024);
    if(!bytes.subarray(0,1024).includes("%PDF-"))throw Error();
    const doc=await readPdfBuffer(bytes,"Axis Capital · "+kind+" notice.pdf");
    const text=doc.pages.map(p=>p.text).join(" ").replace(/\s+/g," ");
    const asOf=noticeCalendar(text,kind,kind==="anchor"?anchor:open,report.checked.slice(0,10));
    if(!asOf)throw Error();
    const meta={issuer:s.issuerName,name:doc.fileName,owner:"Axis Capital",pages:doc.pageCount,hash:createHash("sha256").update(bytes).digest("hex"),asOf,ingestedAt:doc.ingestedAt,url:link.url};
    if(kind==="price"){
     report.suggestions.push({...meta,...extractTerms(doc.pages,s.issuerName)});
    }else{
     report.suggestions.push({...meta,method:"PDF text",book:extractAnchor(doc.pages,s.issuerName)});
    }
   }catch{report.messages.push("Check the linked "+kind+" document manually. Its dates, layout or issuer could not be verified.")}
  }
 }catch{report.messages.push("Axis Capital index unavailable. You can still import local notices.")}
 if(!s.filing&&!report.suggestions.some(e=>!("book" in e)))report.messages.push("No verified price notice found.");
 if(!s.anchorNotice&&!report.suggestions.some(e=>"book" in e))report.messages.push("No verified anchor allocation found.");
 return {...s,discovery:report,audit:appendEvent(s.audit,{actor:"system",action:"Checked public notice sources",timestamp:report.checked,afterValue:JSON.stringify(report),reason:"Draft suggestions only. Check original documents."})};
}
