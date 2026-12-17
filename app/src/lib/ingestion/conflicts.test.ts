import {it,expect} from "vitest";
import ExcelJS from "exceljs";
import {readNewRhp} from "./general";
import {resolveException,gate} from "../case/case";
import {renderPack,exceptionsCsv} from "../templates/pack";
const cover="Example Limited Corporate Identity Number Red Herring Prospectus ";
const line=(n:number)=>"Equity shares of face value of ₹ "+n+" each.";
const read=(rows:string[])=>readNewRhp({fileName:"Test.pdf",sha256:"a".repeat(64),ingestedAt:"2026-12-01T00:00:00Z",pageCount:rows.length,needsOcr:[],pages:rows.map((text,i)=>({page:i+1,text:(i?"":cover)+text}))},"");
it("preserves distinct readings on one page without duplicate evidence",()=>{
 const s=read([line(2)+line(2)+line(10)]);
 expect(s.upload!.candidates.face_value?.alternatives?.map(r=>r.value)).toEqual([2,10]);
 expect(s.fields.find(f=>f.key==="face_value")?.record.value).toBeNull();
});
it("binds a review to the chosen page and exports both readings",async()=>{
 const s=read([line(2),line(10)]);
 const pick=(page:number)=>resolveException(s,"EXC-face_value","Analyst","10","Confirmed on the corrected cover",undefined,"RHP p."+page);
 expect(()=>pick(1)).toThrow(/page/);
 const reviewed=pick(2);
 expect(gate(reviewed).chainBrokenAt).toBeNull();
 expect(reviewed.fields.find(f=>f.key==="face_value")).toMatchObject({quote:"face value of ₹ 10 each",record:{value:10,pageOrSection:"p.2 · reviewer Analyst"}});
 expect(exceptionsCsv(reviewed)).toContain("Test.pdf p.1");
 const audit=JSON.parse(new TextDecoder().decode((await renderPack(reviewed,"audit")).bytes));
 expect(audit.conflictingReadings.map((r:{value:number})=>r.value)).toEqual([2,10]);
 const wb=new ExcelJS.Workbook();
 await wb.xlsx.load((await renderPack(reviewed,"working")).bytes.buffer);
 const sheet=wb.getWorksheet("Conflicting readings")!;
 expect(sheet.rowCount).toBe(3);
 expect(sheet.getCell("I2").value).toBe(10);
});
it("compares the pre-offer capital table with the summary and withholds a discrepancy",()=>{
 const make=(n:number)=>read([line(2),"Equity Shares outstanding prior to the Offer 10,000 Equity Shares","Issued, subscribed and paid - up share capital (before the offer) Equity shares comprising: "+n+" equity shares of face value ₹ 2 each"]);
 expect(make(10000).fields.find(f=>f.key==="pre_issue_shares")?.record.value).toBe(10000);
 expect(make(10100).upload?.candidates.pre_issue_shares?.alternatives?.map(r=>r.value)).toEqual([10000,10100]);
});
