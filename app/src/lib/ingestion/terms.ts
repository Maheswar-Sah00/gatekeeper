import sources from "./milestone-sources.json";
import {isMilestone} from "./milestone";
import { sha256Hex } from "../audit/sha256";
import type { CaseState } from "../case/case";
import type { SourcePage } from "../extraction/verify-citation";

export interface Terms {
  floor:number; cap:number; lot:number; page:number; excerpt:string; method:string;
}
export interface Filing extends Terms {
  name:string; issuer:string; owner:string; asOf:string; ingestedAt:string; hash:string;
  pages:number; url?:string;
}
export const tonboUrl="https://live.jmfl.com/od/UploadedFiles/1ACACE31-A0DB-415D-B763-B1A5992D36D6.pdf#page=1";
export const allotmentUrl="https://nsearchives.nseindia.com/corporate/ADV_INE0LDG01026_22OCT2026.pdf#page=3";
export const isTonbo=(s:CaseState)=>!s.isSample && s.issuerName==="Tonbo Imaging India Limited" && s.sourceFile==="Tonbo_RHP.pdf" && !!s.audit[0]?.action.includes("85e1fde8bb46");
export function publishedTerms(s:CaseState):Filing|undefined {
  if(isMilestone(s))return {...sources.terms};
  if(!isTonbo(s))return;
  return tonboNotice(s.issuerName);
}
export function tonboNotice(issuer:string):Filing {
  const source={issuer,name:"Tonbo price-band advertisement",owner:"JM Financial",asOf:"2026-10-12",
    method:"Public notice · manually transcribed",url:tonboUrl,floor:665,cap:700,lot:21,page:1,pages:6,
    excerpt:"Price band ₹665–700 per share. Minimum 21 shares, in multiples of 21."};
  return {...source,ingestedAt:"2026-12-15",hash:sha256Hex(JSON.stringify(source))};
}
const normalize=(t:string)=>t.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function extractTerms(pages:SourcePage[],issuer:string):Terms{
  const name=normalize(issuer);
  if(!name || !normalize(pages[0]?.text.slice(0,8000)??"").replace(/comp any/g,"company").includes("equity shares of "+name+" company ") && !(" "+normalize(pages[0]?.text.slice(0,1800)??"")+" ").includes(" "+name+" "))
    throw Error("Issuer name not found. Check that this notice belongs to the current issuer.");
  const hits:Terms[]=[];
  for(const p of pages){
    const raw=p.text.replace(/\s+/g," ");
    const t=raw.replace(/(price band\s*:?\s*[\x60₹]?\s*[\d,]+\s+)t o(\s+[\x60₹]\s*)(\d(?: \d){1,5})(?= per equity share)/gi,(_,a,b,c)=>a+"to"+b+c.replaceAll(" ","")).replace(/mul tiples/gi,"multiples");
    const prices=/price\s*band\s*[:\-]?\s*(?:INR|Rs\.?|₹|\x60)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:to|[-–—])\s*(?:INR|Rs\.?|₹|\x60)?\s*([\d,]+(?:\.\d{1,2})?)\s*per\s+equity\s+share/gi;
    for(const m of t.matchAll(prices)){
      const part=t.slice(m.index,m.index+1100);
      const lots=part.match(/minimum\s+of\s+([\d,]+)\s+equity\s+shares.{0,160}?multiples\s+of\s+([\d,]+)\s+equity\s+shares/i);
      if(!lots)continue;
      const n=(v:string)=>Number(v.replaceAll(",",""));
      const floor=n(m[1]!),cap=n(m[2]!),lot=n(lots[1]!);
      if(!(floor>0&&cap>=floor&&cap<=1e6&&Number.isSafeInteger(lot)&&lot>0&&lot<=1e7&&lot===n(lots[2]!)))
        throw Error("Price or minimum lot conflicts with the stated increment. Review the original notice.");
      hits.push({floor,cap,lot,page:p.page,method:"PDF text",excerpt:raw===t?part.slice(0,(lots.index??0)+lots[0].length):raw.slice(Math.max(0,m.index-25),m.index+(lots.index??0)+lots[0].length+25)});
    }
  }
  if(!hits.length) throw Error("No complete price band and matching lot increment found. Check the source page or use a clearer English notice.");
  if(new Set(hits.map(r=>[r.floor,r.cap,r.lot].join("|"))).size!==1) throw Error("Multiple price bands or lot sizes detected. Review the document before accepting terms.");
  return hits[0]!;
}
export function differences(s:CaseState,f:Filing){
  const changes:string[]=[];
  for(const [key,label,value] of [["price_band_low","Floor",f.floor],["price_band_high","Cap",f.cap],["bid_lot","Lot",f.lot]] as const){
    const current=s.fields.find(a=>a.key===key)?.record.value;
    if(current!=null && Number(current)!==value)changes.push(label+" "+current+" → "+value);
  }
  if(s.filing && f.asOf<s.filing.asOf)changes.push("Earlier notice than the accepted version");
  return changes;
}
