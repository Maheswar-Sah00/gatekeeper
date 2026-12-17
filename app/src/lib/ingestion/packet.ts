import {attachPolicy} from "./investment-policy";
import {z} from "zod";
import {appendEvent} from "../audit/audit-chain";
import {saveExposure,saveScenario,ReviewError} from "../case/case";
import {exposureSchema} from "../case/exposure";
import {readNewRhp} from "./general";
import {extractAnchor} from "./anchor";
import {extractTerms} from "./terms";
import {attach} from "./evidence";
import type {IngestedDocument} from "./pdf-pages";

const planSchema=z.object({budgetINR:z.number().positive(),exposure:exposureSchema}).strict();
const actor="Automatic document check";
function classify(doc:IngestedDocument){
 const first=doc.pages[0]?.text.replace(/\s+/g," ").slice(0,2500)??"";
 if(/\binvestment policy\b/i.test(first.slice(0,900))&&!/red herring prospectus/i.test(first))return "policy";
 if(doc.pageCount<=25){
  if(/anchor (?:investor )?allocation letter|allocation of [\d,]+ equity shares in aggregate/i.test(first))return "anchor";
  if(/price band (?:advertisement|notice)|price band\s*[:–-]\s*(?:INR|Rs\.?|₹|\x60)?\s*\d/i.test(first)&&!/^(?:.{0,170})red herring prospectus/i.test(first))return "price";
 }
 return "rhp";
}
export function buildPacket(docs:IngestedDocument[],issuer:string,id:string,plan?:unknown){
 const by=(kind:string)=>docs.filter(d=>classify(d)===kind);
 const rhps=docs.length===1&&!by("policy").length?docs:by("rhp");
 if(rhps.length!==1||docs.length>4||by("policy").length>1||by("anchor").length>1||by("price").length>1)
  throw new ReviewError("Select one RHP and at most one notice of each type. For an unfamiliar layout, upload the RHP alone and use Filings.");
 const rhp=rhps[0]!;
 let s=readNewRhp(rhp,issuer);
 s.upload!.id=id;
 const timestamp=rhp.ingestedAt;
 for(const kind of ["price","anchor"]){
  const d=by(kind)[0];
  if(!d||d===rhp)continue;
  const first=d.pages[0]!.text.replace(/\s+/g," ");
  const date=first.match(/\b(?:notice date|dated?|as of)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9} \d{1,2},? \d{4}|\d{1,2} [A-Za-z]{3,9} \d{4})\b/i)?.[1];
  const ms=date?Date.parse(date+" UTC"):NaN;
  if(!Number.isFinite(ms))throw new ReviewError("Notice date unclear. Upload the RHP alone and add the dated notice under Filings.");
  const asOf=new Date(ms).toISOString().slice(0,10);
  if(asOf>timestamp.slice(0,10))throw new ReviewError("Notice has a future date.");
  if(date?.includes("-")&&asOf!==date)throw new ReviewError("Invalid notice date.");
  if(!!s.upload?.simulation!==/\b(?:fictional|simulation|simulated)\b/i.test(first.slice(0,360)))throw new ReviewError("Training and live documents cannot be combined.");
  const meta={name:d.fileName,issuer:s.issuerName,hash:d.sha256,owner:"Local upload",asOf,ingestedAt:timestamp,pages:d.pageCount};
  try{
   const e=kind==="price"?{...meta,...extractTerms(d.pages,s.issuerName)}:{...meta,method:"PDF text",book:extractAnchor(d.pages,s.issuerName)};
   const expected=s.fields.find(f=>f.key===(kind==="anchor"?"anchor_bid_date":"bid_open_date"))?.record.value;
   if(typeof expected==="string"&&(kind==="anchor"?asOf!==expected:asOf>expected))throw Error("Notice conflicts with the offer calendar.");
   if(kind==="anchor"&&s.filing&&asOf<s.filing.asOf)throw Error("Anchor date precedes the price notice.");
   s=attach(s,e,actor,"Issuer and date checked during local draft import. No human approval.",timestamp);
  }catch(err){throw new ReviewError(kind+" notice: "+(err instanceof Error?err.message:"Check PDF layout."))}
 }
 if(plan!==undefined)s=applyBudget(s,plan,timestamp);
 const policy=by("policy")[0];
 if(policy)try{s=attachPolicy(s,policy)}catch(e){throw new ReviewError(e instanceof Error?e.message:"Check policy PDF.")}
 if(docs.length>1)s.audit=appendEvent(s.audit,{actor,timestamp,action:"Imported document pack "+id,afterValue:JSON.stringify(docs.map(d=>({sha256:d.sha256,parser:d.parser,scanned:d.scanned}))),reason:"Draft only. Confirm material inputs before use."});
 return {state:s,rhp};
}

export function applyBudget(s:ReturnType<typeof readNewRhp>,plan:unknown,timestamp:string){
  const parsed=planSchema.safeParse(plan);
  if(!parsed.success||!s.filing)throw new ReviewError("Budget JSON needs budgetINR, exposure and a matching price notice.");
  const {budgetINR,exposure:x}=parsed.data;
  if(x.issuerName.toLowerCase()!==s.issuerName.toLowerCase())throw new ReviewError("Exposure belongs to another issuer.");
  if(s.anchorNotice&&s.anchorNotice.asOf>x.asOf)throw new ReviewError("Anchor letter is later than the comparison date.");
  const {floor,cap,lot}=s.filing;
  const left=(limit:number,used:number)=>Math.max(0,Math.round(limit*100)-Math.round(used*100))/100;
  s=saveScenario(s,{mode:"budget",floor,cap,lot,amount:budgetINR,issuer:left(x.issuer.limit,x.issuer.used),
    annual:left(x.annual.limit,x.annual.used),exposure:left(x.exposure.limit,x.exposure.used),group:left(500000000,x.groupUsed),
    asOf:x.asOf,source:x.source},actor,timestamp);
  s=saveExposure(s,{...x,issuerName:s.issuerName},actor,timestamp);
  return s;
}
