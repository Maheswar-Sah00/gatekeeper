import { appendEvent,verifyChain } from "../audit/audit-chain";
import { ReviewError,type CaseState } from "../case/case";
import { differences,isTonbo,publishedTerms,type Filing } from "./terms";
import type { AnchorBook } from "./anchor";
import letters from "./letters.json";

export interface AnchorNotice {
  issuer:string; name:string; owner:string; asOf:string; ingestedAt:string; hash:string;
  pages:number; url?:string; method:string; book:AnchorBook;
}
export type Evidence = Filing | AnchorNotice;
export function examples(s:CaseState):Evidence[]{
 if(s.upload)return s.discovery?.suggestions??[];
 const terms=publishedTerms(s);
 return [...(terms?[terms]:[]),...letters.slice().sort((a,b)=>Number(b.issuer===s.issuerName)-Number(a.issuer===s.issuerName))];
}
export function anchorLines(e:AnchorNotice){
 const b=e.book, rows=[...b.rows].sort((a,b)=>b.shares-a.shares);
 const pct=(n:number)=>(100*n/b.totalShares).toFixed(2)+"%";
 const cash=b.totalShares*b.price;
 return [
  b.totalShares.toLocaleString("en-IN")+" shares × ₹"+b.price.toLocaleString("en-IN")+" = ₹"+(cash/1e7).toFixed(2)+" crore",
  rows.length+" allocation rows · distinct investor count "+(b.investorCount??"unconfirmed"),
  ...[1,5,10].filter(n=>n<=rows.length).map(n=>"Top "+n+" by allocation row · "+pct(rows.slice(0,n).reduce((a,x)=>a+x.shares,0))),
  ...(b.mutualFundShares!=null?["Domestic mutual funds · "+pct(b.mutualFundShares)+" of shares"]:[]),
  e.name+" · pp. "+Math.min(...rows.map(r=>r.page))+"–"+Math.max(...rows.map(r=>r.page))+" · "+e.asOf,
 ];
}
export function conflicts(s:CaseState,e:Evidence){
 const out="book" in e?[]:differences(s,e);
 const old="book" in e?s.anchorNotice:s.filing;
 if(old && old.hash!==e.hash)out.push("Replaces "+old.name+" dated "+old.asOf);
 const price="book" in e?e.book.price:s.anchorNotice?.book.price;
 const terms="book" in e?s.filing:e;
 if(price!=null&&terms&&(price<terms.floor||price>terms.cap))out.push("Anchor price outside the price band");
 if("book" in e && s.market?.anchors)out.push("An earlier manual allocation snapshot will be superseded");
 return out;
}
export function attach(s:CaseState,e:Evidence,actor:string,reason:string,now=new Date().toISOString()):CaseState{
 if(!actor || actor.trim().length<2 || !reason || reason.trim().length<15)throw new ReviewError("Enter your reviewer name and a reason of at least 15 characters.");
 if(verifyChain(s.audit)!==null)throw new ReviewError("Broken audit chain.");
 if(s.issuerName!==e.issuer || s.isSample)throw new ReviewError("This evidence belongs to a different case.");
 if(e.asOf>now.slice(0,10))throw new ReviewError("Future notice date.");
 const anchor="book" in e;
 const old=anchor?s.anchorNotice:s.filing;
 if(old?.hash===e.hash)throw new ReviewError("This source is already attached.");
 if(old && old.asOf>e.asOf)throw new ReviewError("A newer notice is already attached.");
 if(conflicts(s,e).includes("Anchor price outside the price band"))throw new ReviewError("Review the conflicting price before attaching.");
 const audit=appendEvent(s.audit,{actor:actor.trim(),action:actor==="Automatic document check"?(anchor?"parsed anchor letter for draft":"parsed price band for draft"):anchor?"accepted anchor letter":"accepted price band",timestamp:now,
   beforeValue:JSON.stringify(old??s.fields.filter(f=>f.key.startsWith("price_band_")).map(f=>f.record.value)),
   afterValue:JSON.stringify(e),reason:reason.trim()});
 if(anchor){
   const market=s.market?.anchors ? s.market.valuation ? {...s.market,anchors:undefined} : undefined : s.market;
   return {...s,market,anchorNotice:e,audit,approval:null};
 }
 const fields=s.fields.filter(f=>f.key!=="bid_lot").slice();
 const spec=[["price_band_low",e.floor,"Floor price"],["price_band_high",e.cap,"Cap price"],["bid_lot",e.lot,"Bid lot"]] as const;
 const exceptions=s.exceptions.slice();
 for(const [key,value,label] of spec){
  const index=fields.findIndex(f=>f.key===key);
  const record={fieldName:fields[index]?.record.fieldName??label,value,unit:key==="bid_lot"?"shares":"₹/share",period:"IPO",sourceFile:e.url??e.name,
    pageOrSection:"PDF p."+e.page+" · "+e.asOf+" · reviewer: "+actor,confidence:1,validationStatus:"verified" as const};
  const field={key,record,quote:e.excerpt};
  if(index<0)fields.push(field);else fields[index]=field;
  const i=exceptions.findIndex(c=>c.id==="EXC-"+key);
  if(i>=0)exceptions[i]={...exceptions[i]!,resolved:true,resolution:{reviewer:actor,selectedValue:value,rationale:reason,timestamp:now}};
 }
 return {...s,fields,exceptions,filing:e,exposureSnapshot:undefined,scenario:undefined,audit,approval:null};
}

export const rhpChecks=[
 {key:"issue_type",page:89,value:"Offer for sale",why:"The offer summary lists only the offer for sale of up to 12,174,046 shares."},
 {key:"fresh_issue_shares",page:139,value:"0",why:"The objects section confirms the issuer receives no proceeds from this offer for sale."},
 {key:"objects_of_issue",page:139,value:"Listing benefits and offer for sale. No proceeds to the issuer.",why:"The stated objects and utilization section distinguish listing benefits from selling shareholder proceeds."},
 {key:"auditor_qualifications",page:445,value:"No qualifications, reservations or emphasis of matters reported for the June 2026 quarter and preceding three fiscal years.",why:"The statement applies to the audit reports for the three months ended June 30, 2026 and the last three fiscal years."}
];
export function guidedChecks(s:CaseState){
 return isTonbo(s)?rhpChecks.filter(c=>s.exceptions.some(e=>e.id==="EXC-"+c.key&&!e.resolved)):[];
}

export function acceptExample(s:CaseState,id:unknown,reviewer:string,rationale:string){
 const source=examples(s).find(e=>e.hash===id);
 if(!source)throw new ReviewError("Unknown source reference.");
 return attach(s,source,reviewer,rationale);
}
