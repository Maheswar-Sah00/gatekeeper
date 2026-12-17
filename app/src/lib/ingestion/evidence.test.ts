import {ownership} from "../case/ownership";
import { describe, expect, it } from "vitest";
import { sampleCase } from "../case/sample-case";
import { appendEvent,verifyChain } from "../audit/audit-chain";
import { extractTerms,publishedTerms } from "./terms";
import { acceptExample,attach,examples,type AnchorNotice } from "./evidence";
import { renderPack } from "../templates/pack";
import ExcelJS from "exceljs";

const issuer="Tonbo Imaging India Limited";
const raw=issuer+" Price band: ₹665.00 to ₹700 per equity share. Minimum of 21 equity shares of face value ₹2 and in multiples of 21 equity shares.";
function seed(){
 const s=sampleCase();
 return {...s,isSample:false,sourceFile:"Tonbo_RHP.pdf",audit:appendEvent([],{actor:"test",timestamp:"2026-12-15",action:"ingested 85e1fde8bb46"})};
}
const reason="Compared against the original document.";
describe("Filing review",()=>{
 it("keeps the promoter maximum-sale estimate separate from the outstanding evidence gap",()=>{
   const s=seed(), x=ownership(s)!;
   expect(x.sold).toBe(2299700);
   expect(x.after).toBe(8342600);
   expect(x.pct*100).toBeCloseTo(14.564061,6);
   expect(s.fields.find(f=>f.key==="promoter_holding_post_pct")?.record.value).toBeNull();
   expect(ownership({...s,issuerName:"Another Company Limited"})).toBeNull();
 });
 it("recognizes price range and increment without taking the face value",()=>{
   expect(extractTerms([{page:1,text:raw}],issuer)).toMatchObject({floor:665,cap:700,lot:21});
   expect(extractTerms([{page:2,text:raw.replace(issuer,"Milestone Gears Limited").replace("665","211").replace("700","222").replaceAll("21 equity","67 equity")}],"Milestone Gears Limited")).toMatchObject({floor:211,cap:222,lot:67});
 });
 it("rejects inconsistent lots, different issuers and competing caps",()=>{
   expect(()=>extractTerms([{page:1,text:raw.replace("of 21","of 20")}],issuer)).toThrow();
   expect(()=>extractTerms([{page:1,text:raw}],"Another Company")).toThrow();
   expect(()=>extractTerms([{page:1,text:raw},{page:2,text:raw.replace("700","710")}],issuer)).toThrow();
 });
 it("does not allow another issuer's evidence or an unknown digest",()=>{
   const s=seed();
   expect(()=>acceptExample(s,examples(s)[2]!.hash,"Analyst",reason)).toThrow(/different case/);
   expect(()=>acceptExample(s,"unknown","Analyst",reason)).toThrow();
 });
 it("requires review and preserves the old record when resolving terms",()=>{
   const s=seed(), f=publishedTerms(s)!;
   expect(()=>attach(s,f,"","")).toThrow();
   const updated=attach(s,f,"Analyst",reason);
   expect(updated.fields.find(a=>a.key==="bid_lot")?.record.value).toBe(21);
   expect(s.fields.find(a=>a.key==="price_band_high")?.record.value).toBe(750);
   expect(verifyChain(updated.audit)).toBeNull();
   expect(()=>attach(updated,f,"Analyst",reason)).toThrow(/already/);
 });
 it("checks the exported primary table independently of the repeated mutual fund annexure",async()=>{
   const s=seed(),book=examples(s)[1] as AnchorNotice;
   expect(book.book.rows).toHaveLength(43);
   expect(book.book.rows.reduce((sum,row)=>sum+row.shares,0)).toBe(3648013);
   const reviewed=attach(s,book,"Analyst",reason);
   const wb=new ExcelJS.Workbook();
   await wb.xlsx.load((await renderPack(reviewed,"working")).bytes.buffer);
   const sheet=wb.getWorksheet("Anchor allocations")!;
   expect(wb.getWorksheet("Promoter scenario")!.getCell("B10").result).toBeCloseTo(8342600/57282100,10);
   expect(sheet.getCell("E45").result).toBe(2553609100);
   expect(sheet.getCell("B46").formula).toBe("B45-3648013");
   expect(verifyChain(reviewed.audit)).toBeNull();
 });
});
