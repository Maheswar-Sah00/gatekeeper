import type {CaseField,Reading} from "../case/case";
import type {SourcePage} from "../extraction/verify-citation";

// Optional history. Keep the required IPO checklist independent of statement availability.
const balance=[
 ["ppe","Property, plant and equipment",/\bproperty,?\s+plant and equipment\b/i],
 ["capital_wip","Capital work in progress",/\bcapital work[ ‐‑–-]+in[ ‐‑–-]+progress\b/i],
 ["rou","Right-of-use assets",/\bright[ ‐‑–-]+of[ ‐‑–-]+use assets\b/i],
 ["intangibles","Intangible assets",/\bintangible assets\b(?! under development)/i],
 ["noncurrent_assets","Total non-current assets",/\btotal non[ -]*current assets\b/i],
 ["inventory","Inventories",/\binventories\b/i],
 ["receivables","Trade receivables",/\btrade receivables\b/i],
 ["cash","Cash and cash equivalents",/\bcash and cash equivalents?\b/i],
 ["other_current","Other current assets",/\bother current assets\b/i],
 ["current_assets","Total current assets",/\btotal current assets\b/i],
 ["assets","Total assets",/\btotal assets\b/i],
 ["equity_capital","Equity share capital",/\bequity share capital\b/i],
 ["other_equity","Other equity",/\bother equity\b/i],
 ["equity","Total equity",/\btotal equity\b(?! and liabilities)/i],
 ["noncurrent_liabilities","Total non-current liabilities",/\btotal non[ -]*current liabilities\b/i],
 ["current_liabilities","Total current liabilities",/\btotal current liabilities\b/i]
] as const;
const income=[
 ["other_income","Other income",/\bother income\b/i],
 ["income","Total income",/\btotal income\b/i],
 ["staff","Employee benefit expenses",/\bemployee benefits? expenses?\b/i],
 ["finance","Finance costs",/\bfinance costs?\b(?!\s*,)/i],
 ["depreciation","Depreciation and amortisation",/\bdepreciation and amorti[sz]ation(?: expenses?)?\b/i],
 ["expenses","Total expenses",/\btotal expenses?\b/i]
] as const;
export const statementCapacity=(balance.length+income.length)*3;
const amount=/^(?:\(\s*)?-?(?:\d{1,3}(?:\s*,\s*\d\s*\d\s*\d)+|\d+)\s*\.\s*\d\s*\d\)?(?=\s|$)/;
function values(t:string,count:number,scale:number){
 const prefix=t.match(/^\s*(?:\([A-Z]+(?:\s*[=+]\s*[A-Z +\-]+)?\)\s+)?(?:=\s*\([A-Z +\-]+\)\s+)?(?:\d{1,2}[A-Z]?\s+)?/i)![0];
 let cursor=prefix.length;
 const cells:(number|null)[]=[];
 for(let i=0;i<count;i++){
  const rest=t.slice(cursor);
  const token=rest.match(amount)?.[0]??rest.match(/^[-–—](?=\s|$)/)?.[0];
  if(!token||token.startsWith("(")!==token.endsWith(")"))return;
  const n=Number(token.replace(/[,\s)]/g,"").replace("(","-"));
  if(token.length>1&&!Number.isFinite(n))return;
  cells.push(token.length===1?null:Number((n*scale).toFixed(6)));
  cursor+=token.length;
  cursor+=t.slice(cursor).match(/^\s*/)![0].length;
 }
 if(/^(?:\(?-?\d[\d,]*\.|\d+\s+\d+\.\d|%)/.test(t.slice(cursor)))return;
 return {cells:cells.slice(-3),end:cursor};
}
export function statementHistory(pages:SourcePage[],file:string){
 const entries=new Map<string,{label:string;year:number;readings:Reading[]}>();
 // A summary may corroborate restated accounts but cannot establish a reading alone.
 const summaries=new Map<string,Reading[]>();
 let continuation:{next:number;header:string}|undefined;
 let latest=0;
 for(const {page,text:raw} of pages){
  // Some PDF text layers place the heading and units after all data rows.
  const footer=raw.match(/restated (?:consolidated )?statement of (?:assets? and liabilities|profit and loss) all amounts (?:are )?(?:\x60|₹|INR|Rs\.?)\s*(?:in )?(?:millions?|crores?|lakhs?)\b.{0,85}$/i);
  let text=footer&&/^(\d+ )?particulars\b/i.test(raw)&&!/\bstandalone\b/i.test(raw)
   ?footer[0]+" "+raw.slice(0,footer.index):raw;
  // A summary may start below an introduction or immediately after a balance sheet.
  if(!/standalone|subsidiary|notes to (?:the )?restated/i.test(raw)){
   const embedded=raw.match(/(?:^\d*\s*summary financial information .{0,800}?|total equity and liabilities [\d,. ()-]+ )(restated (?:consolidated )?statement of (?:assets and liabilities|profit and loss)\b.*)$/i);
   if(embedded)text=embedded[1]!;
   // Some text layers place just the title at the very end of the page.
   const trailing=raw.match(/\brestated (?:consolidated )?statement of profit and loss(?: notes)?(?: \d+)?$/i);
   if(trailing&&/\bCIN\b.{1,90}all amounts.{1,100}particulars/i.test(raw.slice(0,350)))
    text=trailing[0]+" "+raw.slice(0,trailing.index);
  }
  const summary=text.match(/^(?:\d+ )?summary statement of (assets? and liabilities|profit and loss) (?=particulars\b)/i);
  const continued:{next:number;header:string}|undefined=continuation?.next===page&&/^(?:\d+ )?particulars as at /i.test(text)?continuation:undefined;
  continuation=undefined;
  if(summary)text="Restated "+text.slice(text.toLowerCase().indexOf("summary"));
  if(continued)text="Restated Summary Statement of Assets and Liabilities "+text;
  const head=text.slice(0,800);
  if(/standalone|independent auditor|notes to (?:the )?restated|subsidiary financial/i.test(head.slice(0,310)))continue;
  const title=head.match(/\brestated\s+(?:consolidated\s+)?(?:summary\s+)?(?:statement of\s+)?(balance sheet|assets? and liabilities|profit and lo\s*s\s*s)\b/i);
  if(!title||title.index!>220)continue;
  const rows=/profit/i.test(title[1]!)?income:balance;
  const header=head.slice(title.index!+title[0].length).split(/\b(?:property,?\s+plant|revenue from operations|non[ -]*current assets)\b/i)[0]!;
  const unit=header.match(/(?:₹|INR|Rs\.?|Indian Rupees|\x60)\s*(?:in\s+)?(million|crore|lakh)s?\b/i);
  if(!unit)continue;
  const scale=unit[1]!.toLowerCase()==="crore"?10:unit[1]!.toLowerCase()==="lakh"?.1:1;
  const dates=Array.from(header.replace(/\b20(\d) (\d)\b/g,"20$1$2").replace(/\bMarch 31,? (20\d\d) (20\d\d) (20\d\d)\b/gi,"March 31, $1 March 31, $2 March 31, $3").replace(/\bfiscal (20\d\d)/gi,"March 31, $1").matchAll(/\b(?:(March|June|September|December)\s+(\d{1,2})|(\d{1,2})(?:st|th)?\s+(March|June|September|December))\s*,?\s*(20\d\d)/gi));
  if(dates.length<3||dates.length>5||dates.slice(-3).some(d=>!/^march$/i.test(d[1]??d[4]!)||(d[2]??d[3])!=="31"))continue;
  const year=Number(dates.at(-3)![5]);
  if(year-1!==Number(dates.at(-2)![5])||year-2!==Number(dates.at(-1)![5]))continue;
  if(dates.slice(0,-3).some(d=>/march/i.test(d[0]))||/months? ended/i.test(header)&&dates.length===3)continue;
  if(summary||continued){
   if(rows===balance){
    const signature=scale+":"+dates.map(d=>d[0].toLowerCase()).join("|");
    if(continued&&continued.header!==signature)continue;
    continuation={next:page+1,header:signature};
   }
  }else latest=Math.max(year,latest);
  for(const [key,label,pattern] of rows){
   const match=text.match(pattern);
   if(!match||match.index!<title.index!||/other than\s*$/i.test(text.slice(0,match.index)))continue;
   const start=match.index!,end=start+match[0].length;
   const parsed=values(text.slice(end,end+220),dates.length,scale);
   if(!parsed)continue;
   const quote=text.slice(start,end+parsed.end).trim();
   parsed.cells.forEach((value,i)=>{
    if(value===null)return;
    const period="FY"+(year-i),id="statement_"+key+"_"+period.toLowerCase()+"_mn";
    if(summary||continued){
     if(!summaries.has(id))summaries.set(id,[]);
     summaries.get(id)!.push({value,period,quote,page});
     return;
    }
    if(!entries.has(id))entries.set(id,{year:year-i,label,readings:[]});
    entries.get(id)!.readings.push({value,period,quote,page});
   });
  }
 }
 const fields:CaseField[]=[];
 const evidence:Record<string,Reading[]>={};
 for(const [key,{year,label,readings}] of entries){
  if(year<latest-2)continue;
  readings.push(...(summaries.get(key)??[]));
  const first=readings[0]!;
  const conflict=readings.some(r=>r.value!==first.value);
  const verified=!conflict&&new Set(readings.map(r=>r.page)).size>=2;
  evidence[key]=readings;
  fields.push({key,quote:first.quote,record:{fieldName:label+" · "+first.period,period:first.period,unit:"₹ million",sourceFile:file,
   pageOrSection:"p."+readings.map(r=>r.page).join(", "),value:conflict?null:first.value,
   confidence:verified?1:0,validationStatus:verified?"verified":"flagged"}});
 }
 return {fields,evidence};
}
