import {it,expect} from "vitest";
import {buildPacket} from "./packet";
import {gate} from "../case/case";
import {compare} from "../case/scenario";
const name="Fixture Industries Limited";
function pdf(text:string,n:number){
 return {fileName:"Document"+n+".pdf",pages:[{page:1,text}],pageCount:1,needsOcr:[],ingestedAt:"2026-12-15T10:00:00Z",sha256:String(n).repeat(64)};
}
const id="d".repeat(64);
const rhp=pdf(name+" Corporate Identity Number ABC Red Herring Prospectus",1);
const price=pdf(name+" Price band notice. Notice date 2026-12-03. Price band: INR 180 to INR 192 per equity share. Minimum of 75 equity shares and multiples of 75 equity shares.",2);
const anchor=pdf(name+' Anchor allocation letter. Notice date 2026-12-07. (Equity Shares) of '+name+' (the Company). Allocation of 100 Equity Shares in aggregate to Anchor Investors at the Anchor Investor Allocation Price of ₹ 192.00. Name of Anchor Investor No. of Equity Shares Allocated Total Amount Allocated (₹) 1. Example Fund 100 100% 192 19200 Total 100 100% 19200',3);
const amount={limit:100000000,used:10000000};
const plan={budgetINR:70000000,exposure:{issuerName:name,source:"Test schedule p.1",asOf:"2026-12-07",currency:"INR",issuer:amount,annual:amount,exposure:amount,groupUsed:0}};
it("classifies unordered files and builds a dated draft from evidence",()=>{
 const {state:s}=buildPacket([anchor,rhp,price],"",id,plan);
 expect(s.anchorNotice?.book.totalShares).toBe(100);
 expect(s.upload?.id).toBe(id);
 expect(compare(s.scenario!).cap.lots).toBe(4861);
 expect(s.scenario?.issuer).toBe(90000000);
 expect(gate(s).chainBrokenAt).toBeNull();
 expect(gate(s).canGenerate).toBe(false);
});
it("rejects a different issuer, an out-of-band allocation, duplicates and mixed simulations",()=>{
 for(const t of [price.pages[0]!.text.replace(name,"Wrong Limited"),price.pages[0]!.text.replace("192","190"),price.pages[0]!.text+" Training simulation"]){
  expect(()=>buildPacket([rhp,pdf(t,4),anchor],"",id)).toThrow();
 }
 expect(()=>buildPacket([rhp,price,price],"",id)).toThrow();
 expect(()=>buildPacket([rhp],"",id,plan)).toThrow();
 expect(()=>buildPacket([rhp,price],"",id,{...plan,exposure:{...plan.exposure,issuerName:"Unrelated Ltd"}})).toThrow();
});
it("holds conflicting annual values and accepts matching ones across two pages",()=>{
 const text="Summary of restated financial information INR in million Particulars March 31, 2026 March 31, 2025 March 31, 2024 Revenue from operations 100.00 80.00 60.00 Profit for the year 12.00 11.00 8.00";
 const d={...rhp,pageCount:3,pages:[...rhp.pages,{page:2,text},{page:3,text:text.replace("12.00","10.00")}]};
 const {state:s}=buildPacket([d],"",id);
 expect(s.fields.find(f=>f.key==="revenue_fy_latest_mn")?.record.value).toBe(100);
 expect(s.fields.find(f=>f.key==="pat_fy_latest_mn")?.record.value).toBeNull();
 expect(s.upload?.candidates.pat_fy_latest_mn?.quote).toContain("Conflicting");
});
