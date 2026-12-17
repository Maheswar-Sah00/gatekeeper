import {isMilestone} from "../ingestion/milestone";
import type ExcelJS from "exceljs";
import type {CaseState} from "./case";
import {isTonbo} from "../ingestion/terms";

// Manually checked printed figures. Only the identified Tonbo RHP can use these.
const definitions=[
 ["EBITDA margin","ebitda_fy_latest_mn","revenue_fy_latest_mn","Revenue from operations",28.85,432,"%"],
 ["Revenue growth","revenue_fy_latest_mn","revenue_fy_prior_mn","Prior fiscal year revenue",-22.69,437,"%"],
 ["PAT margin","pat_fy_latest_mn",3699.39,"Total income",13.75,432,"%"],
 ["Return on equity","pat_fy_latest_mn",5216.49,"Average shareholders’ funds",9.75,432,"%"],
 ["Capital gearing",177.80,"net_worth_mn","Closing equity",0.03,397,"×"],
 ["Net debt / EBITDA",774.31,"ebitda_fy_latest_mn","EBITDA",0.74,432,"×"],
] as const;
export function reconcile(s:CaseState){
 const ms=isMilestone(s);
 if(!isTonbo(s)&&!ms)return [];
 const selected=ms?[
 ["EBITDA margin","ebitda_fy_latest_mn","revenue_fy_latest_mn","Revenue from operations",19.09,413,"%"],
 ["Revenue growth","revenue_fy_latest_mn","revenue_fy_prior_mn","Prior fiscal year revenue",37.33,146,"%"],
 ["PAT margin","pat_fy_latest_mn","revenue_fy_latest_mn","Revenue from operations",4.60,413,"%"],
 ["Return on net worth","pat_fy_latest_mn","net_worth_mn","Closing net worth",20.91,413,"%"]
 ] as const:definitions;
 return selected.map(([name,n,d,basis,reported,page,unit])=>{
   const read=(key:string|number)=>{
     if(typeof key==="number")return {value:key,cell:null,source:"RHP p."+page+" (transcribed)"};
     const index=s.fields.findIndex(f=>f.key===key),r=s.fields[index]?.record;
     const period=key==="revenue_fy_prior_mn"?"FY2025":"FY2026";
     const ok=r?.validationStatus==="verified" && r.period===period && r.unit==="₹ million" &&
       typeof r.value==="number" && Number.isFinite(r.value);
     return {value:ok?r!.value as number:null,cell:ok?"'Extracted Data'!B"+(index+2):null,
       source:ok?r!.sourceFile+" "+r!.pageOrSection:"Check "+key+" · "+period+" · ₹ million"};
   };
   const a=read(n),b=read(d), growth=name==="Revenue growth",scale=unit==="%"?100:1;
   const result=a.value===null||b.value===null||b.value<=0?null:((growth?a.value-b.value:a.value)/b.value)*scale;
   const status=result===null?"Needs input":Math.round(Math.abs(result)*100)*Math.sign(result)===Math.round(reported*100)?"Match":"Mismatch";
   const label=typeof n==="number"?"Net debt":name==="Revenue growth"?"Current revenue":name==="EBITDA margin"?"EBITDA":"PAT";
   return {name,a,b,basis,reported,page,unit,result,status,growth,scale,label};
 });
}
export function noteFor(s:CaseState){
 return isMilestone(s)?"FY2026 · Milestone uses revenue from operations for PAT margin and closing net worth for RoNW. Printed amounts are in ₹ million. RHP p.413 shows 335.07 / 1,602.05 = 20.91508%, rounding to 20.92% vs filed 20.91%. If each input was rounded to ₹0.01 million, possible RoNW spans 20.91470–20.91545%. Precision may explain the difference. Verify unrounded figures.":basisNote;
}
export const basisNote="FY2026 · Tonbo uses total income for PAT margin and average equity for ROE. Capital gearing uses ₹177.80m net debt (PDF p.397). The separate net debt / EBITDA table uses ₹774.31m (p.432). Gross debt / equity uses borrowings before deductions.";
export type Checks=ReturnType<typeof reconcile>;
export function ratioLine(r:Checks[number]){
 return r.name+" · "+r.status+" · "+r.label+" "+(r.a.value??"—")+" ["+r.a.source+"] / "+r.basis+" "+(r.b.value??"—")+" ["+r.b.source+"]"+
 (r.growth?" less one":"")+" · calculated "+(r.result===null?"unavailable":r.result.toFixed(2)+r.unit)+" · filed "+r.reported.toFixed(2)+r.unit+" (PDF p."+r.page+").";
}
export function addReconciliation(wb:ExcelJS.Workbook,rows:Checks,note=basisNote){
 if(!rows.length)return;
 const ws=wb.addWorksheet("RHP comparison",{views:[{state:"frozen",ySplit:1}]});
 [24,19,17,30,17,15,13,18,37,37,15].forEach((width,i)=>ws.getColumn(i+1).width=width);
 ws.addRow(["FY2026","Numerator","₹ million","Denominator","₹ million","Calculated","Filed","Check","Source A","Source B","PDF page"]).font={bold:true};
 rows.forEach((r,i)=>{
  const j=i+2;
  const cell=(a:typeof r.a)=>a.cell?{formula:'IF(ISNUMBER('+a.cell+'),'+a.cell+',"")',result:a.value!}:a.value;
  const expr=(r.growth?"(C"+j+"-E"+j+")":"C"+j)+"/E"+j+"*"+r.scale;
  const result={formula:'IF(AND(COUNT(C'+j+',E'+j+')=2,E'+j+'>0),'+expr+',"Review")',result:r.result??"Review"};
  const status={formula:'IF(ISNUMBER(F'+j+'),IF(ROUND(F'+j+',2)=G'+j+',"Match","Mismatch"),"Needs input")',result:r.status};
  const row=ws.addRow([r.name,r.label,cell(r.a),r.basis,cell(r.b),result,r.reported,status,r.a.source,r.b.source,r.page]);
  row.height=42;row.alignment={wrapText:true,vertical:"middle"};
  for(const c of [6,7])row.getCell(c).numFmt='0.00"'+r.unit+'"';
 });
 ws.mergeCells("A9:K9");ws.getCell("A9").value=note;ws.getCell("A9").alignment={wrapText:true};ws.getRow(9).height=56;
}
