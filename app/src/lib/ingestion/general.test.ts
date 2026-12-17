import {expect,it} from "vitest";
import {readNewRhp} from "./general";
import {resolveException,gate} from "../case/case";
const doc={fileName:"RHP_test.pdf",sha256:"a".repeat(64),ingestedAt:"2026-12-01T00:00:00Z",pageCount:2,needsOcr:[],pages:[
 {page:1,text:"Red Herring Prospectus · Example Limited Fresh issue and Offer for Sale of up to 1,234 equity shares of face value of ₹ 2 each"},
 {page:2,text:"₹ in crore March 31, 2025 March 31, 2024 March 31, 2023 Revenue from operations 501.25 450.32 341.00 Restated loss for the year (20.55) (30.00) (35.50)"}]};
it("preserves scale, dates and losses without auto-approving proposals",()=>{
 const s=readNewRhp(doc,"Example Limited");
 expect(s.upload!.candidates.ofs_shares?.value).toBe(1234);
 expect(s.upload!.candidates.revenue_fy_latest_mn).toMatchObject({value:5012.5,period:"FY2025"});
 expect(s.upload!.candidates.pat_fy_latest_mn?.value).toBe(-205.5);
 expect(s.fields.filter(f=>f.record.value!==null)).toHaveLength(1);
 const edited=resolveException(s,"EXC-pat_fy_latest_mn","Test analyst","-205.5","Matched the loss row in crores",undefined,"RHP p.2");
 expect(edited.fields.find(f=>f.key==="pat_fy_latest_mn")?.record.pageOrSection).toContain("p.2");
 expect(gate(edited).canGenerate).toBe(false);
});
it("rejects unrelated covers and avoids guessing annual columns",()=>{
 expect(()=>readNewRhp(doc,"Another Limited")).toThrow();
 const s=readNewRhp({...doc,pages:doc.pages.map(p=>({...p,text:p.text.replace("March 31, 2025","September 30, 2025")}))},"Example Limited");
 expect(s.upload!.candidates.revenue_fy_latest_mn?.value).toBeUndefined();
});

it("reads an embedded summary ahead of unrelated losses and preserves split digits",()=>{
 const d={...doc,pages:[doc.pages[0]!,{page:35,text:"Unrelated matter ".repeat(100)+"Summary of Restated Consolidated Financial Information ₹ in million Particulars Three months period ended June 30, 2025 June 30, 2024 March 31, 202 5 March 31, 202 4 March 31, 2023 Revenue from operations 18,944.55 15,204.26 66,525.17 54,277.03 37,880.28 Restated profit/(loss) for the period / year 611.7 3 ( 109.5 7 ) 2,973.40 (101.54) (637.57)"},
 {page:495,text:"Notes to restated consolidated financial information (₹ million) March 31, 2025 March 31, 2024 March 31, 2023 Loss for the year (82.04) (61.01) (41.31)"}]};
 const c=readNewRhp(d,"Example Limited").upload!.candidates;
 expect(c.pat_fy_latest_mn).toMatchObject({page:35,value:2973.4,period:"FY2025"});
 expect(c.pat_fy_prior_mn?.value).toBe(-101.54);
 expect(c.pat_stub_mn?.value).toBe(611.73);
});
it("requires different pages to corroborate a cover fact and withholds conflicts",()=>{
 const text="Example Limited Corporate Identity Number Red Herring Prospectus Equity Shares of face value of ₹ 2 each";
 const make=(second:string)=>readNewRhp({...doc,pages:[{page:1,text:text+" "+text},{page:2,text:second}]},"");
 expect(make(text).issuerName).toBe("Example Limited");
 const face=(second:string)=>make(second).fields.find(f=>f.key==="face_value")?.record;
 expect(face(text)?.value).toBe(2);
 expect(face("")?.value).toBeNull();
 expect(face(text.replace("₹ 2","₹ 10"))?.value).toBeNull();
 expect(make(text.replace("₹ 2","₹ 10")).upload!.candidates.face_value?.value).toBeUndefined();
});

it("requires a matching signed series and fiscal header on another page",()=>{
 const first=doc.pages[1]!.text.replace("crore","million");
 const check=(text:string)=>readNewRhp({...doc,pages:[doc.pages[0]!,{page:2,text:first},{page:400,text}]},"Example Limited").fields.find(f=>f.key==="revenue_fy_latest_mn")?.record.value;
 const second="INR million 2025 2024 2023 Revenue from operations 501.25 450.32 341.00 Other income";
 expect(check(second)).toBe(501.25);
 expect(check(second.replace("2025","2026"))).toBeNull();
 expect(check(second.replace("341.00","(341.00)"))).toBeNull();
 expect(check(second.replace("million","crore"))).toBeNull();
});
