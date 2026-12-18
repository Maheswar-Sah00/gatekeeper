import {afterEach,it,expect,vi} from "vitest";
import {assistedProvider,groqReadings,selectExcerpts,relevantEvidence} from "./groq";
import {IPO_FIELDS} from "../extraction/field-specs";
const spec=IPO_FIELDS.find(f=>f.key==="price_band_low")!;
const quote="Price band floor price is 123 rupees per share";
const pages=[{page:5,text:quote}];
const reading={key:spec.key,value:"123",period:"IPO",confidence:0.98,page:5,quote};
afterEach(()=>vi.unstubAllEnvs());
it("uses a server-only credential and rejects invented pages, values and fields",async()=>{
 vi.stubEnv("GROQ_API_KEY","test-only").stubEnv("GATEKEEPER_ASSISTED","1");
 expect(assistedProvider()).toBe("Groq");
 const result=await groqReadings(pages,[spec],async(url,init)=>{
  expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-only");
  expect(init?.body).not.toContain("test-only");
  const fields=[reading,{...reading,page:2},{...reading,key:"other"},{...reading,value:"456"},{...reading,quote:"Invented price 123"}];
  return Response.json({choices:[{message:{content:JSON.stringify({fields})}}]});
 });
 expect(result).toEqual([{...reading,numeric_value:123,found:true}]);
 vi.stubEnv("GATEKEEPER_ASSISTED","0");
 expect(assistedProvider()).toBeNull();
});
it("does not expose provider error details",async()=>{
 vi.stubEnv("GROQ_API_KEY","test-only");
 await expect(groqReadings(pages,[spec],async()=>new Response("private",{status:429}))).rejects.toThrow("Groq unavailable");
});

it("finds late evidence beyond the first 18 pages without sending the full filing",()=>{
 const input=Array.from({length:40},(_,i)=>({page:i+1,text:"Cover page"}));
 input.push({page:41,text:"x".repeat(6000)+" Price band floor price is 123 rupees per share"});
 const result=selectExcerpts(input,[spec]);
 expect(result[0]?.page).toBe(41);
 expect(result[0]?.text).toContain("123 rupees");
 expect(result[0]?.text.length).toBeLessThanOrEqual(1500);
});

it("rejects annual customer percentages for interim fields and facility grades for issuer ratings",()=>{
 expect(relevantEvidence("top_customer_pct_stub","Largest customer accounted for 32% of FY2026 revenue","FY2026")).toBe(false);
 expect(relevantEvidence("top_customer_pct_stub","Largest customer 12% in the three months ended June 2026","June 2026")).toBe(true);
 expect(relevantEvidence("credit_rating","IVR BBB+ for long term facilities","IPO")).toBe(false);
});

it("rejects plausible figures without the required issue component, period or ownership scope",()=>{
 expect(relevantEvidence("fresh_issue_shares","Up to 12,174,046 Equity Shares","IPO")).toBe(false);
 expect(relevantEvidence("fresh_issue_shares","Fresh issue of 12,174,046 Equity Shares","IPO")).toBe(true);
 expect(relevantEvidence("fresh_issue_shares","Fresh issue not applicable. Offer for sale of 12,174,046 Equity Shares","IPO")).toBe(false);
 expect(relevantEvidence("net_worth_mn","Net Worth (in ₹ million) 5,385.37","full FY")).toBe(false);
 expect(relevantEvidence("promoter_holding_pre_pct","our Promoters hold 17.43% of the issued capital","IPO")).toBe(false);
 expect(relevantEvidence("promoter_holding_pre_pct","Promoters and members of the Promoter Group collectively held 91.66%","IPO")).toBe(true);
});
