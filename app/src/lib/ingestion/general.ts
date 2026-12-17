import {statementHistory} from "./statements";
import {readAnnual} from "./annual";
import {IPO_FIELDS} from "../extraction/field-specs";
import {appendEvent} from "../audit/audit-chain";
import type {CaseState,CaseField,Reading} from "../case/case";
import type {IngestedDocument} from "./pdf-pages";

export function readNewRhp(d:IngestedDocument,issuer:string):CaseState{
 const pages=d.pages.map(p=>({page:p.page,text:p.text.replace(/\s+/g," ").trim()}));
 const cover=pages.slice(0,6);
 const norm=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9]/g,"");
 const printed=cover[0]?.text.match(/(?:^|book built (?:offer|issue)\s+)([a-z0-9][a-z0-9 &.'()\-]{0,140}?\s+limited)\s+(?:corporate (?:identity|identification) number|CIN)\b/i)?.[1]??cover[0]?.text.match(/^([A-Z0-9][A-Z0-9 &.'()\-]{0,140}?\s+LIMITED)\s+(?=FICTIONAL|RED HERRING PROSPECTUS|REGISTERED OFFICE)/i)?.[1];
 if(printed&&issuer&&norm(printed)!==norm(issuer))throw Error("Enter the legal issuer name as printed on the cover, or leave it blank to detect it.");
 issuer=issuer||printed||"";
 const identity=cover.find(p=>norm(p.text).includes(norm(issuer)));
 if(!norm(issuer)||!identity)throw Error("Enter the legal issuer name exactly as printed on the cover.");
 if(!cover.some(p=>/RED\s+HERRING\s+PROSPECTUS/i.test(p.text)))throw Error("No readable red herring prospectus heading in the first six pages. Check the PDF or upload a searchable copy.");
 const candidates:NonNullable<CaseState["upload"]>["candidates"]={};
 const readings=new Map<string,Map<string,Reading>>();
 const matches=new Map<string,Map<number,string>>();
 const conflicts=new Set<string>();
 const add=(key:string,page:number,quote:string,value:string|number,period="IPO")=>{
  const first=candidates[key];
  if(!readings.has(key))readings.set(key,new Map());
  const reading={page,quote,value,period};
  readings.get(key)!.set(JSON.stringify(reading),reading);
  if(!first)candidates[key]={page,quote,value,period};
  else if(key==="stub_period"?norm(String(value))!==norm(String(first.value)):(key==="registrar"?norm(String(value))!==norm(String(first.value)):value!==first.value)||period!==first.period)conflicts.add(key);
  if(!matches.has(key))matches.set(key,new Map());
  matches.get(key)!.set(page,quote);
 };
 // Use labelled cover statements only. Do not infer the filing date from a bid date.
 for(const {page,text} of cover.slice(0,3)){
  const cin=text.match(/\b(?:corporate (?:identity|identification) number|CIN)\s*[:\-]?\s*([UL]\d{5}[A-Z]{2}\d{4}[A-Z]\s*[A-Z]\s*[A-Z]\d{6})\b/i);
  if(cin)add("issuer_cin",page,cin[0],cin[1]!.replace(/\s/g,"").toUpperCase(),"RHP date");
  const dated=text.match(/\bred herring prospectus\s+d\s*a\s*t\s*e\s*d\s*:?\s*([a-z]+)\s+(\d\s*\d?)\s*,\s*(20\d\s*\d)\s+please read section 32\b/i);
  if(dated){
   const month="january february march april may june july august september october november december".split(" ").indexOf(dated[1]!.toLowerCase());
   const day=Number(dated[2]!.replace(/\s/g,""));
   const date=new Date(Date.UTC(Number(dated[3]!.replace(/\s/g,"")),month,day));
   if(month>=0&&date.getUTCMonth()===month&&date.getUTCDate()===day)add("rhp_date",page,dated[0],date.toISOString().slice(0,10),"RHP date");
  }
 }
 for(const {page,text} of pages.slice(0,100)){
  if(page>6&&!/^(?:.{0,100})(?:general information|the offer|offer structure|bid\s*\/\s*offer programme|definitions and abbreviations|offer procedure)/i.test(text))continue;
  if(page<=4)for(const face of text.matchAll(/face value of (?:₹|Rs\.?|INR)\s*([\d.]+)\s*(?:\/-)?\s*each/gi))
  if(Number(face[1])>0)add("face_value",page,face[0],Number(face[1]));
  const mixed=text.match(/fresh issue (?:and|&) (?:an )?offer for sale/i);
  if(page<=6&&mixed)add("issue_type",page,mixed[0],"Fresh issue and offer for sale");
  const sale=text.match(/offer for sale of (?:up to )?([\d,]+) equity shares/i);
  if(page<=6&&sale)add("ofs_shares",page,sale[0],Number(sale[1]!.replaceAll(",","")));
  const fresh=text.match(/fresh issue of (?:up to )?([\d,]+) equity shares/i);
  if(page<=6&&fresh)add("fresh_issue_shares",page,fresh[0],Number(fresh[1]!.replaceAll(",","")));
  const lead=text.match(/book running lead managers (?:are|include) ([^.;]{5,200})[.;]/i);
  if(lead)add("book_running_lead_managers",page,lead[0],lead[1]!);
  const namedRegistrar=text.match(/registrar to the (?:offer|issue) is ([a-z0-9 &-]{3,110} Limited)\b/i);
  if(namedRegistrar)add("registrar",page,namedRegistrar[0],namedRegistrar[1]!);
  const reg=text.match(/registrar to the (?:offer|issue).{0,100}?\b((?:KFin Technologies|Link Intime India(?: Private)?|MUFG Intime India(?: Private)?|Bigshare Services(?: Private)?|Cameo Corporate Services) Limited)/i);
  if(reg)add("registrar",page,reg[0],reg[1]!);
  for(const m of text.matchAll(/(anchor investor bid(?:ding)? date|bid\s*\/\s*(?:offer|issue) (?:opens|closes) on)\s*[:*]?\s*(?:\(\d\)\s*)?(?:[a-z ]{3,13},\s*)?([a-z]{3,9} \d{1,2}\s*,\s*20\d\d)/gi)){
   const date=Date.parse(m[2]!.replace(/\s+,/,",")+" UTC");
   if(Number.isFinite(date))add(/anchor/i.test(m[1]!)?"anchor_bid_date":/opens/i.test(m[1]!)?"bid_open_date":"bid_close_date",page,m[0],new Date(date).toISOString().slice(0,10));
  }
 }
 for(const {page,text} of pages){
  const pre=text.match(/equity shares outstanding (?:prior to|before) the (?:offer|issue).{0,60}?(\d{1,3}(?:\s*,\s*\d(?:\s*\d){1,2}){1,}|\d{4,})\s*[#*^]?\s*equity shares/i);
  if(pre)add("pre_issue_shares",page,pre[0],Number(pre[1]!.replace(/[,\s]/g,"")));
  for(const m of text.matchAll(/promoter and promoter group holding (before|after) the offer (?:is|was) ([\d.]+)%/gi)){
   if(Number(m[2])<=100)add(/before/i.test(m[1]!)?"promoter_holding_pre_pct":"promoter_holding_post_pct",page,m[0],Number(m[2]));
  }
  // Only use an explicit pre-offer heading or a capital row immediately before the present offer.
  const capital=text.match(/issued,?\s+subscribed and (?:fully )?paid\s*[-–]?\s*up (?:equity )?share capital\s*(\(?\s*(?:before|prior to) the (?:offer|issue)\s*\)?)?\s*(?:equity shares comprising:\s*)?([\d,]+)\s*[#*^]?\s*equity shares of face value/i);
  if(capital&&(capital[1]||/^[^a-z]{1,110}[A-D)]{0,2}\s*present offer\b/i.test(text.slice(capital.index!+capital[0].length)))){
   const shares=Number(capital[2]!.replaceAll(",",""));
   if(Number.isSafeInteger(shares)&&shares>0)add("pre_issue_shares",page,capital[0],shares);
  }
  const concentration=text.match(/largest customer accounted for ([\d.]+)% of revenue from operations in FY(20\d\d) and ([\d.]+)% in FY(20\d\d)/i);
  if(concentration&&Number(concentration[2])===Number(concentration[4])+1&&Number(concentration[1])<=100&&Number(concentration[3])<=100){
   add("top_customer_concentration_pct",page,concentration[0],Number(concentration[1]),"FY"+concentration[2]);
   add("top_customer_pct_fy_prior",page,concentration[0],Number(concentration[3]),"FY"+concentration[4]);
  }
  const pledge=text.match(/none of the equity shares held by (?:our|the) promoters (?:are|have been) pledged/i);
  if(pledge)add("promoter_pledge_pct",page,pledge[0],0,"RHP date");
  const embeddedIncome=text.match(/total equity and liabilities [\d,. ()-]+ (restated (?:consolidated )?statement of profit and loss\b.*)$/i);
  if(embeddedIncome&&!/standalone|subsidiary/i.test(text))readAnnual(embeddedIncome[1]!,page,add);
  const section=text.search(/summary of (?:selected|restated(?: consolidated)?) financial information/i);
  if(section>=0||/restated consolidated (?:earnings|financial position)|statement of profit and loss|balance sheet/i.test(text.slice(0,220))||page<=Math.max(90,Math.ceil(pages.length*0.26))||/other financial information/i.test(text.slice(0,100)))
   readAnnual(text.slice(Math.max(0,section)),page,add);
  const objects=text.match(/proposes? to utili[sz]e the net proceeds.{0,150}?(?:objects|table below).{0,1600}?(?:general corporate purposes|general corporate purpose)\b/i);
  if(objects&&!candidates.objects_of_issue)add("objects_of_issue",page,objects[0],objects[0]);
 }
 // A second table may use different headers. Require the complete signed three-year
 // sequence, not an isolated number, and matching years, units and row label.
 for(const key of ["revenue_fy_latest_mn","pat_fy_latest_mn","net_worth_mn","total_borrowings_mn","ebitda_fy_latest_mn"]){
  const c=candidates[key];
  if(!c||!/^FY20\d\d$/.test(c.period??"")||conflicts.has(key))continue;
  const year=Number(c.period!.slice(2));
  const figures=c.quote.match(/\(?-?[\d,]+\.\d{2}\)?/g)??[];
  const series=figures.slice(-3);
  if(series.length!==3||new Set(series).size!==3||Number(series[0]!.replace(/[,\)]/g,"").replace("(","-"))!==c.value)continue;
  const label=key.startsWith("pat")?/\b(?:restated )?(?:profit(?:\s*\/\s*\(?loss\)?)?|loss)(?: after tax)? for the (?:period\s*\/\s*)?year\b/i:
   key.startsWith("revenue")?/\brevenue from operations\b/i:key==="net_worth_mn"?/\bnet worth\b/i:key==="total_borrowings_mn"?/\btotal borrowings\b/i:/\bEBITDA\b/;
  const sequence=figures.join(" ");
  for(const {page,text} of pages){
   if(page===c.page||!text.includes(sequence))continue;
   const at=text.indexOf(sequence);
   if(!/\s/.test(text[at-1]??"")||/^[\d,.%]|\s+\(?-?\d[\d,]*\.\d{2}/.test(text.slice(at+sequence.length,at+sequence.length+14)))continue;
   const before=text.slice(Math.max(0,at-1300),at);
   const row=before.slice(-110);
   const m=row.match(label);
   if(!m||!/^\s*(?:\(\d+\)|\d{1,2}|₹\s*millions?|of our company)?\s*$/i.test(row.slice(m.index!+m[0].length))||
    /adjusted\s*$/i.test(row.slice(0,m.index))||/standalone|subsidiary|crore|lakh/i.test(before)||
    !/(?:₹|INR|Rs\.?)\s*(?:in )?millions?\b/i.test(before)||
    !new RegExp("\\b"+year+"\\b.{0,90}\\b"+(year-1)+"\\b.{0,90}\\b"+(year-2)+"\\b").test(before))continue;
   for(const [field,item] of Object.entries(candidates))
    if(item.page===c.page&&item.quote===c.quote&&item.period?.startsWith("FY")&&!conflicts.has(field))
     matches.get(field)?.set(page,sequence);
   break;
  }
 }
 // Only corroborate when the same value and reporting period occur on separate pages.
 const repeatable=new Set(["issuer_cin","rhp_date","issue_type","fresh_issue_shares","ofs_shares","pre_issue_shares","revenue_fy_latest_mn","revenue_fy_prior_mn","pat_fy_latest_mn","pat_fy_prior_mn","pat_fy_prior2_mn","ebitda_fy_latest_mn","net_worth_mn","total_borrowings_mn"]);
 const corroborated:Record<string,number[]>={};
 const dates=["anchor_bid_date","bid_open_date","bid_close_date"];
 const [anchor,open,close]=dates.map(k=>String(candidates[k]?.value??""));
 const ordered=open&&close&&open<=close&&(!anchor||anchor<open);
 for(const [key,hits] of matches){
  const pages=[...hits.keys()];
  if(conflicts.has(key)){
   const first=candidates[key]!;
   first.alternatives=Array.from(readings.get(key)!.values());
   first.period=undefined;
   first.value=undefined;
   first.quote="Conflicting readings on "+(pages.length===1?"page ":"pages ")+pages.join(", ")+". Check the source before choosing a value.";
   continue;
  }
  if(hits.size>=2&&(repeatable.has(key)||key==="face_value"||key==="registrar"||(dates.includes(key)&&ordered)))corroborated[key]=pages;
 }
 const identitySpecs=[
  {key:"issuer_cin",label:"Corporate identity number",find:/corporate identity number/i},
  {key:"rhp_date",label:"RHP date",find:/red herring prospectus dated/i}
 ].filter(spec=>candidates[spec.key]).map(spec=>({...spec,unit:null,critical:false,hint:"Cover"}));
 const specs=[...IPO_FIELDS,...identitySpecs];
 const fields:CaseField[]=specs.map(f=>{
  const name=f.key==="issuer_name";
  if(!name&&!candidates[f.key]){
   for(const p of pages){
    const i=p.text.search(f.find);
    if(i>=0){candidates[f.key]={page:p.page,quote:p.text.slice(Math.max(0,i-45),i+135)};break}
   }
  }
  const c=candidates[f.key];
  return {key:f.key,quote:name?issuer:c?.quote??null,record:{fieldName:f.label,value:name?issuer:corroborated[f.key]?c!.value!:null,unit:f.unit,period:c?.period??null,sourceFile:d.fileName,pageOrSection:name?"p."+identity.page:c?"p."+(corroborated[f.key]?.join(", ")??c.page):"—",confidence:name||corroborated[f.key]?1:0,validationStatus:name||corroborated[f.key]?"verified":"unavailable"}};
 });
 const history=statementHistory(pages,d.fileName);
 fields.push(...history.fields);
 const disputes=history.fields.filter(f=>f.record.value===null);
 for(const f of history.fields){
  const readings=history.evidence[f.key]!;
  const first=readings[0]!;
  candidates[f.key]=f.record.value===null
   ?{page:first.page,quote:"Conflicting financial statement readings. Check each source.",alternatives:readings}
   :{...first};
 }
 const simulation=/\b(?:fictional|simulation|simulated prospectus)\b/i.test(cover[0]?.text.slice(0,360)??"");
 const audit=appendEvent([],{actor:"system",action:"Indexed "+d.fileName+" SHA256 "+d.sha256,timestamp:d.ingestedAt,reason:"Local RHP intake · "+pages.length+" pages · "+(d.parser??"cached text"),afterValue:JSON.stringify({issuer,candidates,corroborated,simulation,statementEvidence:history.evidence})});
 return {issuerName:issuer,sourceFile:d.fileName,isSample:false,upload:{simulation,id:d.sha256,pages:pages.length,lowText:d.needsOcr,candidates,statementEvidence:history.evidence},fields,audit,approval:null,
 internal:{proposedBidCr:0,bankHoldingPct:0,limits:{issuerLimitCr:0,issuerUtilisedCr:0,annualLimitCr:0,annualUtilisedCr:0,exposureLimitCr:0,exposureUtilisedCr:0}},
 exceptions:[...disputes.map(f=>({id:"EXC-"+f.key,relatedField:f.record.fieldName,kind:"conflicting_values" as const,resolved:false,severity:"non_critical" as const,description:"Conflicting financial statement readings. Verify the amount in ₹ million."})),...specs.filter(f=>f.key!=="issuer_name"&&!corroborated[f.key]).map(f=>({id:"EXC-"+f.key,relatedField:f.label,kind:candidates[f.key]?.alternatives?"conflicting_values" as const:"missing_field" as const,resolved:false,severity:f.critical?"critical" as const:"non_critical" as const,description:f.label+(f.unit?" ("+f.unit+")":"")+". Check the original before recording a value."}))]};
}
