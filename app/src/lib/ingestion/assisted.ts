import {appendEvent} from "../audit/audit-chain";
import type {CaseState} from "../case/case";
import {IPO_FIELDS} from "../extraction/field-specs";
import {checkCitation,type ProposedField,type SourcePage} from "../extraction/verify-citation";

export function missingSpecs(s:CaseState){
 return IPO_FIELDS.filter(spec=>{
  const current=s.upload?.candidates[spec.key];
  return current?.value===undefined&&!current?.alternatives?.length&&
   s.exceptions.some(e=>e.id==="EXC-"+spec.key&&!e.resolved);
 });
}
export function proposeMissing(s:CaseState,pages:SourcePage[],answers:ProposedField[]){
 if(!s.upload)return s;
 const candidates={...s.upload.candidates};
 const added:string[]=[];
 for(const {key} of missingSpecs(s)){
  const matches=answers.filter(a=>a.key===key);
  const p=matches[0];
  if(matches.length!==1||!p?.quote||!p.page||checkCitation(pages,p)!=="verified")continue;
  const value=p.numeric_value??p.value;
  if(value===null||value==="")continue;
  candidates[key]={value,page:p.page,quote:p.quote,period:p.period??undefined};
  added.push(key);
 }
 if(!added.length)return s;
 const audit=appendEvent(s.audit,{actor:"System",action:"Added unconfirmed AI readings",timestamp:new Date().toISOString(),
  reason:"Quoted values on the cited pages. Reviewer confirmation required.",afterValue:JSON.stringify(added.map(k=>[k,candidates[k]]))});
 return {...s,approval:null,audit,upload:{...s.upload,candidates}};
}
