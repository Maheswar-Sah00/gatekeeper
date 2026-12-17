import {it,expect} from "vitest";
import {statementHistory,statementCapacity} from "./statements";
import {readNewRhp} from "./general";
import {resolveException,gate} from "../case/case";
const text="Restated Consolidated Balance Sheet INR crore As at September 30, 2025 March 31, 2025 March 31, 2024 March 31, 2023 Non-current assets Total assets 900.00 777.00 600.00 490.00 Other equity (1.00) (25.00) - 40.00";
const parse=(...data:string[])=>statementHistory(data.map((text,i)=>({page:i+1,text})),"source.pdf");
it("keeps only complete fiscal years and treats dashes as missing",()=>{
 expect(statementCapacity).toBe(66);
 expect(parse(text).fields.map(f=>f.record.value)).toEqual([7770,6000,4900,-250,400]);
 expect(parse(text).fields[0]?.record.validationStatus).toBe("flagged");
 expect(parse(text,text).fields[0]?.record.validationStatus).toBe("verified");
 expect(parse(text,text.replace("777","771")).fields[0]?.record.value).toBeNull();
});
it("rejects unclear units, periods and standalone pages",()=>{
 for(const s of [text.replace("INR crore",""),text.replace("2024","2022"),"Standalone "+text,text.replace("March 31","March 29")])expect(parse(s).fields).toHaveLength(0);
});
it("accepts only a page-matched optional reading with a reviewer",()=>{
 const s=readNewRhp({pages:[{page:1,text:"Example Limited Corporate Identity Number ABC Red Herring Prospectus"},{page:2,text}],pageCount:2,fileName:"source.pdf",sha256:"a".repeat(64),needsOcr:[],ingestedAt:"2026-12-01T00:00:00Z"},"");
 const id="EXC-statement_assets_fy2025_mn";
 const confirm=(v:string)=>resolveException(s,id,"Analyst",v,"Checked source and unit conversion.",undefined,"RHP p.2");
 expect(()=>confirm("777")).toThrow();
 const reviewed=confirm("7770");
 expect(gate(reviewed).openExceptions).toBe(gate(s).openExceptions);
 expect(reviewed.fields.find(f=>f.key===id.slice(4))?.record.validationStatus).toBe("verified");
 expect(gate(reviewed).chainBrokenAt).toBeNull();
});
it("accepts split decimal digits and skips narrative finance cost mentions",()=>{
 const t="Restated Statement of Profit and Loss INR million Fiscal 2025 Fiscal 2024 Fiscal 2023 Income before finance costs, taxes and other items Finance costs (C) 1,2 34.5 6 100.00 90.00 Total expenses (E) = (B+C+D) 2,000.00 1,900.00 1,800.00";
 expect(parse(t).fields.map(f=>f.record.value)).toEqual([1234.56,100,90,2000,1900,1800]);
});
it("requires consistent cover disclosures and rejects impossible RHP dates",()=>{
 const cover="Red Herring Prospectus Dated November 2 7, 2025 Please read section 32 Example Limited Corporate Identity Number: U33100DL2008P L C178355";
 const make=(text:string)=>readNewRhp({pages:[1,2].map(page=>({page,text})),pageCount:2,fileName:"example.pdf",sha256:"a".repeat(64),needsOcr:[],ingestedAt:"2026-12-01T00:00:00Z"},"Example Limited");
 const s=make(cover);
 expect(s.fields.find(f=>f.key==="issuer_cin")?.record.value).toBe("U33100DL2008PLC178355");
 expect(s.fields.find(f=>f.key==="rhp_date")?.record.value).toBe("2025-11-27");
 expect(make(cover.replace("2 7","31")).fields.find(f=>f.key==="rhp_date")).toBeUndefined();
});
it("requires a restated source and preserves summary conflicts",()=>{
 const summary="140 Summary Statement of Assets and Liabilities Particulars As at September 30, 2025 March 31, 2025 March 31, 2024 March 31, 2023 INR crore Total assets 900.00 777.00 600.00 490.00";
 const continuation=summary.slice(summary.indexOf("Particulars"),summary.indexOf("Total assets"))+"Other equity (1.00) (25.00) - 40.00";
 expect(parse(summary,summary).fields).toHaveLength(0);
 expect(parse(summary,continuation,text).fields.map(f=>f.record.validationStatus)).toEqual(Array(5).fill("verified"));
 expect(parse(summary.replace("777","775"),text).fields[0]?.record.value).toBeNull();
 for(const bad of [continuation.replace("crore","lakh"),continuation.replace("September","June"),"Standalone "+continuation]){
  expect(parse(summary,bad,text).fields.at(-1)?.record.validationStatus).toBe("flagged");
 }
 expect(parse(summary,"other page",continuation,text).fields.at(-1)?.record.validationStatus).toBe("flagged");
});
it("reads a summary after introductory text and a compact three-year header",()=>{
 const intro="83 Summary financial information The tables below are derived from restated financial information. ";
 const compact=text.replace("March 31, 2025 March 31, 2024 March 31, 2023","March 31, 2025 2024 2023");
 expect(parse(intro+compact,text).fields[0]?.record.validationStatus).toBe("verified");
 expect(parse(intro+compact.replace("2024","2022")).fields).toHaveLength(0);
 expect(parse(intro+"Standalone "+compact).fields).toHaveLength(0);
});
it("handles a trailing income statement heading only with an issuer and unit header",()=>{
 const body="CIN : X (All amounts in INR million) Particulars March 31, 2025 March 31, 2024 March 31, 2023 Revenue from operations 900.00 800.00 700.00 Other income 23 10.00 11.00 12.00 Restated Statement of Profit and Loss Notes 333";
 expect(parse(body).fields.map(f=>f.record.value)).toEqual([10,11,12]);
 expect(parse(body.replace("CIN","")).fields).toHaveLength(0);
});
it("joins split fiscal years and spaced thousands without joining separate amounts",()=>{
 const split=text.replace("2025","202 5").replace("777.00","1 , 777.00");
 expect(parse(split).fields[0]?.record.value).toBe(17770);
});
