import {it,expect} from "vitest";
import ExcelJS from "exceljs";
import {exposureWorkbook,parseExposureWorkbook} from "./exposure-workbook";
const issuer="Example Ltd",date="2026-12-12";
async function filled(change?:(s:ExcelJS.Worksheet)=>void){
 const wb=new ExcelJS.Workbook();
 await wb.xlsx.load((await exposureWorkbook(issuer,date)).buffer);
 const sheet=wb.worksheets[0]!;
 sheet.getCell("B5").value="Ledger 12 December";
 for(let r=6;r<=12;r++)sheet.getCell("B"+r).value=r===7?0:r*100;
 change?.(sheet);
 return new Uint8Array(await wb.xlsx.writeBuffer());
}
it("imports a confirmed zero and preserves unknown share counts",async()=>{
 const bytes=await filled();
 const data=await parseExposureWorkbook(bytes,issuer,date);
 expect(data.issuer).toEqual({limit:600,used:0});
 expect(data.bankSharesBefore).toBeNull();
 await expect(parseExposureWorkbook(bytes,"Other",date)).rejects.toThrow(/match/);
 await expect(parseExposureWorkbook(bytes,issuer,"2026-01-01")).rejects.toThrow(/match/);
});
it("rejects cached formula results, missing, negative and mislabelled balances",async()=>{
 for(const value of [null,-1,{formula:"1+1",result:2}]){
  await expect(parseExposureWorkbook(await filled(s=>{s.getCell("B7").value=value}),issuer,date)).rejects.toThrow();
 }
 await expect(parseExposureWorkbook(await filled(s=>{s.getCell("A7").value="Other"}),issuer,date)).rejects.toThrow(/label/);
});
