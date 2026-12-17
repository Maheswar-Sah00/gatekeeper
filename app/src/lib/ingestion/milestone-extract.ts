import {IPO_FIELDS} from "../extraction/field-specs";
import {appendEvent} from "../audit/audit-chain";
import type {CaseState,CaseField} from "../case/case";
import type {IngestedDocument} from "./pdf-pages";
import {milestoneHash,milestoneFile,addendumUrl} from "./milestone";

// Filing-specific layout. Fail closed if the edition, row or period changes.
export function extractMilestone(d:IngestedDocument):CaseState{
 if(d.sha256!==milestoneHash||d.pages.length!==543)throw Error("Unsupported RHP edition");
 const read=(n:number,re:RegExp)=>{
   const text=d.pages[n-1]?.text.replace(/\s+/g," ")??"";
   const m=text.match(re);
   if(!m)throw Error("Missing evidence on PDF page "+n+" for "+re.source);
   return m;
 };
 const map=new Map<string,CaseField>();
 const add=(key:string,value:string|number,page:number,quote:string,period="IPO",label?:string,unit?:string)=>{
   const spec=IPO_FIELDS.find(f=>f.key===key);
   if(!Number.isFinite(value)&&typeof value!=="string")throw Error("Invalid "+key);
   map.set(key,{key,quote,record:{fieldName:label??spec!.label,value,unit:unit??spec?.unit??null,period,sourceFile:milestoneFile,pageOrSection:"p."+page,confidence:1,validationStatus:"verified"}});
 };
 const num=(s:string)=>Number(s.replace(/[,\s]/g,""));
 const name=read(1,/MILESTONE GEARS LIMITED/)[0];
 add("issuer_name","Milestone Gears Limited",1,name);
 const offer=read(81,/Offer of Equity Shares.*?Offer for Sale.{0,116}?million/);
 const amounts=[...offer[0].matchAll(/₹\s*([\d,\s.]+)\s*million/g)].map(a=>num(a[1]!));
 if(amounts.length!==3||amounts[0]!==amounts[1]!+amounts[2]!)throw Error("Fresh and OFS proceeds do not reconcile");
 const type=read(1,/Fresh Issue and Offer for Sale/)[0];add("issue_type",type,1,type);
 add("fresh_amount_mn",amounts[1]!,81,offer[0],"IPO","Fresh issue ceiling","₹ million");
 add("ofs_amount_mn",amounts[2]!,81,offer[0],"IPO","OFS ceiling","₹ million");
 const face=read(81,/face value of ₹\s*(\d+) each/);
 add("face_value",num(face[1]!),81,face[0]);
 const pre=read(81,/Equity Shares outstanding prior to the Offer.{0,80}?([\d,]+) Equity Shares/);
 add("pre_issue_shares",num(pre[1]!),81,pre[0]);
 const dates=read(2,/ANCHOR INVESTOR BIDDING DATE.*?CLOSES ON.*?2026/)[0].match(/DECEMBER \d+, 2026/g);
 if(dates?.length!==3)throw Error("Incomplete bid schedule");
 ["anchor_bid_date","bid_open_date","bid_close_date"].forEach((k,i)=>add(k,dates[i]!,2,dates[i]!));
 const managers=read(2,/JM Financial Limited.*?Motilal Oswal Investment Advisors Limited/)[0];
 add("book_running_lead_managers",managers.match(/JM Financial Limited|Axis Capital Limited|Motilal Oswal Investment Advisors Limited/g)!.join(", "),2,managers);
 const registrar=read(2,/KFin Technologies Limited/)[0];add("registrar",registrar,2,registrar);
 const header=read(413,/Three months ended June 30, 2026 Three months ended June 30, 2025 Fiscal 2026 Fiscal 2025 Fiscal 2024/)[0];
 add("stub_period","Three months ended June 30, 2026",413,header,"Q1 FY2027");
 function row(re:RegExp,keys:(string|null)[]){
   const quote=read(413,re)[0];
   const values=quote.replace(/\s*,\s*/g,",").replace(/(\.\d) (\d)(?= |$)/g,"$1$2").match(/[\d,]+\.\d{2}/g);
   if(values?.length!==5)throw Error("Unexpected FY columns: "+quote);
   keys.forEach((k,i)=>{if(k)add(k,num(values[i]!),413,quote,["Q1 FY2027","Q1 FY2026","FY2026","FY2025","FY2024"][i]!)});
 }
 row(/Restated profit for the period\/year \(I\) [\d., ]+/,["pat_stub_mn",null,"pat_fy_latest_mn","pat_fy_prior_mn","pat_fy_prior2_mn"]);
 row(/Revenue from operations \(B\) [\d., ]+/,[null,null,"revenue_fy_latest_mn","revenue_fy_prior_mn"]);
 row(/EBITDA \(A = I\+II\+III\+IV\) [\d., ]+/,[null,null,"ebitda_fy_latest_mn"]);
 row(/Net worth \(B\) [\d., ]+/,[null,null,"net_worth_mn"]);
 const debt=read(426,/Our total borrowings were ₹ [\d,.]+ million as on June 30, 2026, compared to ₹ ([\d,.]+) million as of March 31, 2026/);
 add("total_borrowings_mn",num(debt[1]!),426,debt[0],"FY2026");
 const promoter=read(116,/Promoter and Promoter Group 6 [\d,]+ - - [\d,]+ ([\d.]+)/);
 add("promoter_holding_pre_pct",num(promoter[1]!),116,promoter[0],"RHP date · see addendum");
 const customer=read(26,/Revenue from the single largest customer\* [\d,. %]+/)[0];
 const percentages=[...customer.matchAll(/([\d.]+)%/g)];
 if(percentages.length!==5)throw Error("Customer periods unclear");
 for(const [k,i,year] of [["top_customer_pct_stub",0,"Q1 FY2027"],["top_customer_concentration_pct",2,"FY2026"],["top_customer_pct_fy_prior",3,"FY2025"]] as const)
   add(k,num(percentages[i]![1]!),26,customer,year+" · product sales", "Largest customer · product sales "+year);
 const rating=read(123,/IVR A - for long term facilities and IVR A2\+ for short term facilities on December 31, 2025/)[0];
 add("credit_rating",rating,123,rating,"2025-12-31 · historical, outlook absent");
 const objects=read(120,/1\. Repayment\/ prepayment.*?3\. General corporate purposes\./)[0];
 add("objects_of_issue",objects,120,objects);
 const eps=read(145,/Our Company [\d,.]+ 2.00 \[●\] \[●\] [\d.]+ ([\d.]+) [\d.]+%/);
 add("diluted_eps",num(eps[1]!),145,eps[0],"FY2026","Diluted EPS","₹/share");
 const pledge=read(110,/As on the date of this Red Herring Prospectus, none of the Equity Shares held by our Promoters are pledged/)[0];
 add("promoter_pledge_pct",0,110,pledge,"Promoters only · RHP date · pledge");
 read(330,/does not contain any modification requiring adjustments.*?Note 44 to the Restated Financial Information/)[0];
 const dues=read(394,/Provident fund of ₹ 0.0047 million.*?till 30 June 2026 due to mismatch in employee records with Company and PF department/)[0];
 add("auditor_qualifications","No modification requiring restatement adjustments (p.330). Note 44, CARO statutory dues — "+dues,394,dues,"FY2026 and June 2026 · see p.330 and Note 44");

 const missing=IPO_FIELDS.filter(f=>!map.has(f.key));
 for(const f of missing)map.set(f.key,{key:f.key,quote:null,record:{fieldName:f.label,value:null,unit:f.unit,period:null,sourceFile:milestoneFile,pageOrSection:"—",confidence:0,validationStatus:"unavailable"}});
 const fields=[...map.values()];
 const audit=appendEvent([],{actor:"system",timestamp:d.ingestedAt,action:"Indexed "+d.pageCount+" pages of "+milestoneFile+" SHA256 "+d.sha256,reason:"Local text extraction. PDF p.4 intentionally blank."});
 return {issuerName:"Milestone Gears Limited",sourceFile:milestoneFile,isSample:false,fields,
   internal:{proposedBidCr:0,bankHoldingPct:0,limits:{issuerLimitCr:0,issuerUtilisedCr:0,annualLimitCr:0,annualUtilisedCr:0,exposureLimitCr:0,exposureUtilisedCr:0}},
   audit:appendEvent(audit,{actor:"system",timestamp:d.ingestedAt,action:"Parsed "+(fields.length-missing.length)+" fields with local filing-specific rules",afterValue:missing.length+" gaps"}),
   approval:null,exceptions:missing.map(f=>({id:"EXC-"+f.key,relatedField:f.label,kind:"missing_field",resolved:false,severity:f.critical?"critical":"non_critical",
    description:f.key==="promoter_holding_post_pct"?"Review the transfer addendum and final allocation before entering post-offer ownership. "+addendumUrl:
    ["ofs_shares","fresh_issue_shares"].includes(f.key)?"Share count is a placeholder on PDF p.81. Confirm final allocation, without rounding the disclosed amount into shares.":f.label+" requires separate evidence."}))};
}
