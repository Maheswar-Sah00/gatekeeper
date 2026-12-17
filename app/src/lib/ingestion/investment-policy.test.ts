import {expect,it} from "vitest";
import {parsePolicy} from "./investment-policy";
import type {IngestedDocument} from "./pdf-pages";
const policy=(text:string)=>parsePolicy({pages:[{page:1,text:"Investment Policy\nEffective date: 2026-01-01\n"+text}],needsOcr:[]} as unknown as IngestedDocument);
it("normalizes inclusive constraints and retains source wording",()=>{
 const p=policy("• Exposure to a single issuer shall be limited to INR 10 crore\nMinimum free float: 25%\nBank holding must not be more than 1%");
 expect(p.rules.map(r=>[r.op,r.value])).toEqual([["<=",100000000],[">=",25],["<=",1]]);
 expect(p.rules[0]?.quote).toContain("shall be limited to");
});
it("rejects reversed validity periods and leaves conditional limits open",()=>{
 const p=policy("Valid through 2025-12-31\nBank holding no more than 1% except for underwriting");
 expect(p.warnings).toContain("Expiry precedes effective date.");
 expect(p.rules[0]?.value).toBeUndefined();
});
