import type {CaseState} from "./case";
import type ExcelJS from "exceljs";
import {isTonbo} from "../ingestion/terms";

// RHP-only sensitivity, tied to this source fingerprint. Never a confirmed allocation.
export function ownership(s:CaseState){
 if(!isTonbo(s))return null;
 const sellers=[
  {name:"Arvind Kondangi Lakshmikumar",shares:1150000},
  {name:"Ankit Kumar",shares:580000},
  {name:"Cecilia D’Souza",shares:230000},
  {name:"Vinimaya Advisory LLP",shares:339700},
 ];
 const before=10642300, outstanding=57282100;
 const sold=sellers.reduce((n,row)=>n+row.shares,0),after=before-sold;
 const pct=after/outstanding;
 const text="Maximum-sale scenario · If all four promoter and group sellers transfer their stated maximums, holdings fall from "+before.toLocaleString("en-IN")+" to "+after.toLocaleString("en-IN")+" shares ("+(pct*100).toFixed(2)+"% of "+outstanding.toLocaleString("en-IN")+"). The RHP gives ceilings, so final holdings require separate evidence. Tonbo RHP PDF pp. 1, 89 and 129.";
 return {before,outstanding,sellers,sold,after,pct,text};
}
export function addOwnership(wb:ExcelJS.Workbook,x:NonNullable<ReturnType<typeof ownership>>){
 const w=wb.addWorksheet("Promoter scenario");
 w.columns=[{width:43},{width:23},{width:64}];
 w.addRow(["Full sale of disclosed maximums","Shares","Tonbo RHP · PDF page"]).font={bold:true};
 w.addRow(["Promoters and group before offer",x.before,"129 · category A"]);
 w.addRow(["Outstanding before and after",x.outstanding,"89 · equity shares outstanding"]);
 for(const seller of x.sellers)w.addRow([seller.name,seller.shares,"1 · maximum shares offered"]);
 w.addRow(["Maximum shares sold",{formula:"SUM(B4:B7)",result:x.sold},"Four sellers, including the promoter group"]);
 w.addRow(["Shares retained",{formula:"B2-B8",result:x.after},"Assumes full sale and unchanged total shares"]);
 w.addRow(["Illustrative holding",{formula:'IF(AND(B3>0,B9>=0,B9<=B3),B9/B3,"Review")',result:x.pct},"Scenario only. Do not use as actual ownership or free float."]).font={bold:true};
 w.getColumn(2).numFmt="#,##0";w.getCell("B10").numFmt="0.00%";
}
