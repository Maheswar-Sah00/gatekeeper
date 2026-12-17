import {afterEach,it,expect,vi} from "vitest";
import {assistedProvider,groqReadings} from "./groq";
import {IPO_FIELDS} from "../extraction/field-specs";
const spec=IPO_FIELDS.find(f=>f.key==="price_band_low")!;
const quote="Floor price is 123 rupees per share";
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
