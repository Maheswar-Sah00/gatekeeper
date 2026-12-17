import type {CaseState} from "../case/case";
import {exposureView} from "../case/exposure";
import type {IngestedDocument} from "./pdf-pages";
import type {ComplianceTestRecord} from "../calc-engine/types";
import {appendEvent} from "../audit/audit-chain";
const labels={
 market:"Market capitalisation",float:"Free float",holding:"Bank ownership",group:"Group concentration",
 issuer:"Issuer exposure",annual:"Annual investment",exposure:"Aggregate exposure",
 rating:"Credit rating",profit:"Profitability",stop:"Stop loss"
};
type Key=keyof typeof labels;
type Rule={page:number;quote:string;key:Key;op?:string;value?:number;grade?:string};
export type Policy={hash:string;name:string;effective?:string;until?:string;rules:Rule[];warnings:string[];simulation:boolean};
const patterns:Record<Key,RegExp>={
 market:/market cap(?:italisation|italization)?\b/i,float:/free float\b/i,holding:/bank (?:shareholding|holding|ownership)/i,
 group:/(?:industry\s*\/\s*group|industry|group) (?:allotment concentration|concentration|exposure|limit)/i,
 issuer:/(?:single )?issuer exposure|exposure to (?:a |any )?single issuer/i,annual:/annual investment/i,exposure:/aggregate exposure/i,
 rating:/credit rating/i,profit:/profit(?:able|ability| after tax)/i,stop:/stop loss/i
};
const grades=["D","C","CC","CCC","B-","B","B+","BB-","BB","BB+","BBB-","BBB","BBB+","A-","A","A+","AA-","AA","AA+","AAA"];
function iso(input:string){
 const n=Date.parse(input+" UTC");
 if(Number.isFinite(n)&&(/^\d{4}-/.test(input)?new Date(n).toISOString().slice(0,10)!==input:new Date(n).getUTCDate()!==parseInt(input)))return undefined;
 return Number.isFinite(n)?new Date(n).toISOString().slice(0,10):undefined;
}
export function parsePolicy(doc:IngestedDocument):Policy{
 const rules:Rule[]=[],warnings:string[]=[];
 const header=doc.pages[0]?.text.slice(0,900)??"";
 if(!/\binvestment policy\b/i.test(header))throw Error("A readable Investment Policy heading is required.");
 const policy:Policy={name:doc.fileName,hash:doc.sha256,simulation:/\b(?:training|fictional|simulation)\b/i.test(header),rules,warnings};
 const text=doc.pages.map(p=>p.text).join("\n");
 for(const field of ["effective","until"] as const){
  const re=field==="effective"?/\b(?:effective(?: date| from)?|valid from)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]{3,9} 20\d\d)/gi:/\b(?:valid until|valid through|valid till|expires(?: on)?|expiry date)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]{3,9} 20\d\d)/gi;
  const dates=[...new Set(Array.from(text.matchAll(re),m=>iso(m[1]!)))];
  if(dates.length===1)policy[field]=dates[0];
  if(dates.length>1||dates.includes(undefined))warnings.push("Ambiguous "+field+" date.");
 }
 if(!policy.effective)warnings.push("Effective date missing.");
 if(!policy.until&&/\b(?:valid until|valid through|valid till|expires|expiry date)\b/i.test(text))warnings.push("Expiry date unclear.");
 if(policy.effective&&policy.until&&policy.until<policy.effective)warnings.push("Expiry precedes effective date.");
 if(doc.scanned?.length)warnings.push("OCR transcription on pages "+doc.scanned.join(", ")+". Verify against the original.");
 if(doc.needsOcr.length)warnings.push("Check low-text pages "+doc.needsOcr.join(", ")+".");
 for(const p of doc.pages){
  const lines=p.text.replace(/(must not exceed|at least|not less than|shall not exceed|must be|below|INR|Rs\.?)\s*\n\s*(?=(?:INR|Rs\.?|₹|\d+(?:[,.]\d+)*\s*(?:%|crore|lakh|million)))/gi,"$1 ");
  for(const raw of lines.split(/\n|(?<=[.;])\s+(?=\d+[.)]\s)/)){
   const quote=raw.trim().replace(/\s+/g," ");
   const t=quote.replace(/^[•▪●]\s*/,"").replace(/[≥≤]/g,m=>" "+m+" ").replace(/\s+/g," ").trim().replace(/^(?:clause\s+)?\d+(?:\.\d+)*[.):]?\s+/i,"").replace(/[-‐‑](?=[a-z])/gi," ").replace(/−/g,"-").replace(/[.;]$/,"");
   const keys=(Object.keys(patterns) as Key[]).filter(k=>patterns[k].test(t));
   if(!keys.length){
    if(/(?:%|crore|lakh|unless|except|subject to|notwithstanding|provided that)/i.test(t))warnings.push("Unparsed p."+p.page+" · "+quote.slice(0,200));
    continue;
   }
   const key=keys[0]!;
   const r:Rule={page:p.page,quote,key};
   rules.push(r);
   if(keys.length!==1||/except|unless|subject to|waiv|notwithstanding|provided that|override|exempt/i.test(t))continue;
   if(key==="rating"){
    const grade=t.toUpperCase().match(/^(?:MINIMUM )?CREDIT RATING(?: MUST BE| SHALL BE|:)?(?: AT LEAST)? ([ABC][ABC]?[ABC]?[+-]?)(?: OR BETTER)? (?:WITH )?STABLE(?: OUTLOOK)?$/)?.[1];
    if(grade&&grades.includes(grade))r.grade=grade;
    continue;
   }
   if(key==="profit"){
    if(/^profitable in each of the (?:preceding|last|previous) (?:3|three) (?:financial )?years$/i.test(t))r.value=3;
    continue;
   }
   const body=t.replace(patterns[key],"").replace(/\s+/g," ").trim()
    .replace(/^(minimum|maximum)\s*[:=]\s*/i,"$1 ")
    .replace(/\b(?:shall be limited to|must be limited to|shall not be more than|must not be more than|no more than)\b/i,"at most")
    .replace(/\b(?:shall not be less than|must not be less than|no less than)\b/i,"at least");
   const match=body.match(/^(?:(?:post issue|in issuer|in the issuer|limit|threshold|at|of|must be|shall be|must remain|shall remain|:)\s*)*(at least|minimum|not less than|at most|maximum|shall not exceed|must not exceed|not exceeding|less than|below|under|more than|above|<=|>=|≤|≥|<|>)?\s*(?:INR|Rs\.?|₹)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*(%|per cent|percent|crores?|cr\.?|lakhs?|million)(?: from acquisition price)?$/i);
   if(!match)continue;
   const unit=match[4]!.toLowerCase(),percent=/^%|^per/.test(unit);
   if(percent!==["float","holding","stop"].includes(key))continue;
   const n=Number(match[2]!.replaceAll(",","")+(match[3]??""));
   if(n<=0||n>(percent?100:1e6))continue;
   const op=match[1]?.toLowerCase();
   if(!op&&key!=="stop")continue;
   if(key==="stop"&&op)continue;
   r.op=!op?"monitor":/^(at least|minimum|not less than|>=|≥)$/.test(op)?">=":/^(above|more than|>)$/.test(op)?">":/^(below|under|less than|<)$/.test(op)?"<":"<=";
   r.value=percent?n:Math.round(n*(unit.startsWith("lakh")?1e5:unit==="million"?1e6:1e7));
  }
 }
 if(!rules.length)warnings.push("No supported clauses detected.");
 for(const k of Object.keys(labels) as Key[])if(rules.filter(r=>r.key===k).length>1)warnings.push("Multiple clauses for "+labels[k]+".");
 return policy;
}
export function attachPolicy(s:CaseState,doc:IngestedDocument):CaseState{
 const policy=parsePolicy(doc);
 if(policy.simulation!==!!s.upload?.simulation)throw Error("Do not mix training and live documents.");
 if(s.policy?.hash===policy.hash)return s;
 return {...s,policy,approval:null,audit:appendEvent(s.audit,{actor:"Policy parser",action:"Read policy for draft comparison",timestamp:doc.ingestedAt,beforeValue:s.policy?.hash??null,afterValue:JSON.stringify(policy),reason:"Extracted clauses do not authorise investment."})};
}
type Inputs={creditRating:string|null;creditOutlook?:string|null;profitableLastThreeYears:boolean|null;postIssueMarketCapCr:number|null};
export function policyComparison(s:CaseState,f:Inputs):ComplianceTestRecord[]{
 const p=s.policy;
 if(!p)return [];
 const x=exposureView(s),h=x?.ownership;
 const date=s.scenario?.asOf??s.filing?.asOf??s.audit[0]?.timestamp.slice(0,10);
 const current=date&&p.effective&&p.effective<=date&&(!p.until||date<=p.until)&&!p.warnings.length;
 const rows:ComplianceTestRecord[]=p.rules.map((r,i)=>{
  const out:ComplianceTestRecord={rule:"Policy "+(i+1)+" · "+labels[r.key],policyClause:p.name+" p."+r.page,threshold:r.quote,actualValue:null,status:"manual_review"};
  if(!current){out.actualValue="Check version, date or exceptions";return out}
  function result(pass:boolean,value:string){out.actualValue=value;out.status=pass?"pass":"fail";return out}
  if(r.key==="rating"&&r.grade&&f.creditRating&&grades.includes(f.creditRating)&&f.creditOutlook==="stable")return result(grades.indexOf(f.creditRating)>=grades.indexOf(r.grade),f.creditRating+" stable");
  if(r.value==null)return out;
  if(r.key==="profit"&&f.profitableLastThreeYears!=null)return result(f.profitableLastThreeYears,String(f.profitableLastThreeYears));
  if(r.key==="stop"){out.actualValue="Await acquisition price";out.status="conditional";return out}
  const test=(a:bigint,b:bigint)=>r.op==="<"?a<b:r.op==="<="?a<=b:r.op===">"?a>b:a>=b;
  if(r.key==="holding"||r.key==="float"){
   if(!h?.total||h.error)return out;
   const count=r.key==="holding"?(h.before==null?null:h.before+Math.max(h.cap,h.floor)):h.float;
   return count==null?out:result(test(BigInt(count)*10000n,BigInt(h.total)*BigInt(Math.round(r.value*100))),count+" / "+h.total+" shares");
  }
  const cash=r.key==="market"?(f.postIssueMarketCapCr==null?null:f.postIssueMarketCapCr*1e7):x?.rows.find(row=>row.key===r.key)?.total;
  if(cash==null||!Number.isSafeInteger(Math.round(cash*100)))return out;
  return result(test(BigInt(Math.round(cash*100)),BigInt(r.value)*100n),"INR "+cash.toLocaleString("en-IN",{maximumFractionDigits:2}));
 });
 if(!current||p.warnings.length)rows.push({rule:"Policy document review",policyClause:p.name,threshold:p.warnings.join(" ")||"Effective period mismatch",actualValue:date??null,status:"manual_review"});
 return rows;
}
