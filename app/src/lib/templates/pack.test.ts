import {describe,it,expect} from "vitest";
import ExcelJS from "exceljs";
import {sampleCase} from "../case/sample-case";
import {metricsFor,issueTerms,saveMarket,saveScenario,resolveException,gate} from "../case/case";
import {compare,type Scenario} from "../case/scenario";
import {sampleMarket} from "../case/market-analysis";
import {renderPack,exceptionsCsv} from "./pack";
const x:Scenario={floor:650,cap:700,lot:20,mode:"budget",amount:70000000,issuer:72000000,annual:100000000,group:100000000,exposure:100000000,source:"Test terms",asOf:"2026-10-14"};
describe("Treasury working",()=>{
  it("changes lots with budget and headroom with fixed lots",()=>{
    const {floor,cap}=compare(x);
    expect([floor.lots,cap.lots,floor.residual]).toEqual([5384,5000,8000]);
    expect(compare({...x,mode:"lots",amount:5384}).cap.balance).toEqual(-3376000);
    expect(()=>compare({...x,cap:400})).toThrow();
    expect(()=>compare({...x,lot:0})).toThrow();
  });
  it("excludes flagged inputs, counts fresh proceeds, and never assumes unchanged mixed equity",()=>{
    const s=sampleCase();
    expect(metricsFor(s).find(m=>m.metric.includes("Issue size"))).toBeUndefined();
    const set=(k:string,value:string|number)=>{
      const f=s.fields.find(a=>a.key===k)!; f.record={...f.record,value,validationStatus:"verified"};
    };
    set("issue_type","both");set("pre_issue_shares",9e6);set("ofs_shares",2e6);set("price_band_high",100);
    expect(issueTerms(s).shares).toBeNull();
    set("fresh_issue_shares",1e6);
    expect(metricsFor(s).slice(0,2).map(m=>m.result)).toEqual([30,100]);
    s.fields.push({...s.fields.find(a=>a.key==="pre_issue_shares")!,key:"post_issue_shares"});
    set("post_issue_shares",9e6);
    expect(issueTerms(s).conflict).toBe(true);
  });
  it("rejects unsupported reviewer input and synthetic imports on a real case",()=>{
    expect(()=>resolveException(sampleCase(),"EXC-price_band_high","Maker","bad","Test source says bad value")).toThrow();
    expect(()=>saveMarket({...sampleCase(),isSample:false},sampleMarket,"Maker")).toThrow();
  });
  it("renders one revision across four outputs, preserving linked workbook cells",async()=>{
    const s=saveScenario(sampleCase(),x,"Maker");
    expect(gate(s).chainBrokenAt).toBeNull();
    const files=await Promise.all((["working","note","exceptions","audit"] as const).map(k=>renderPack(s,k)));
    for(const f of files){expect(f.name).toContain(s.audit.at(-1)!.hash.slice(0,12));expect(f.bytes.length).toBeGreaterThan(100)}
    const wb=new ExcelJS.Workbook();
    await wb.xlsx.load(files[0]!.bytes.buffer);
    expect(wb.getWorksheet("Bid Scenarios")).toBeDefined();
    expect(wb.getWorksheet("Market evidence")).toBeDefined();
    expect(new TextDecoder().decode(files[2]!.bytes)).toContain("manual_review");
    expect(JSON.parse(new TextDecoder().decode(files[3]!.bytes)).chainIntact).toBe(true);
  });
  it("escapes formula-like CSV values",()=>{
    const s=sampleCase();s.exceptions[0]!.description="=1+1";
    expect(exceptionsCsv(s)).toContain("'=1+1");
  });
});

it("does not treat three repeated reporting years as consecutive profit evidence",()=>{
  const s={...sampleCase(),isSample:false};
  for(const f of s.fields.filter(f=>f.key.startsWith("pat_fy") || f.key.startsWith("revenue_fy"))){
    Object.assign(f.record,{period:"FY2026",value:5,validationStatus:"verified"});
  }
  expect(gate(s).checks[2]?.status).toBe("manual_review");
  expect(metricsFor(s).find(m=>m.metric==="Revenue growth %")?.exceptionStatus).toBe("non_comparable_period");
});
