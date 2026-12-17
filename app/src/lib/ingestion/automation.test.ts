import {it,expect} from "vitest";
import {findLinks,discover} from "./discovery";
import {parsePolicy} from "./investment-policy";
import {extractTerms} from "./terms";
import type {IngestedDocument} from "./pdf-pages";
import type {CaseState} from "../case/case";
const policy=(t:string)=>parsePolicy({pages:[{page:1,text:"Investment Policy\nEffective date: 2026-01-01\n"+t}],needsOcr:[]} as unknown as IngestedDocument);
it("preserves units, strict operators and ambiguous clauses",()=>{
 const p=policy("Issuer exposure must not exceed INR 90 lakh\nBank holding must remain below 1%\nFree float at least 5% unless waived");
 expect(p.rules.map(r=>[r.op,r.value])).toEqual([["<=",9000000],["<",1],[undefined,undefined]]);
 expect(policy("Effective date: 2026-02-30\nIssuer exposure below INR 2 crore").warnings.length).toBeGreaterThan(0);
 expect(policy("Issuer exposure below INR 2 crore\nIssuer exposure below INR 3 crore").warnings.length).toBeGreaterThan(0);
});
it("limits lookup to the exact issuer and public origin",async()=>{
 const a="https://www.axiscapital.co.in/contents/";
 expect(findLinks('<h2><button>One Limited</button><a href="'+a+'PriceBand.pdf"><a href="https://example.org/priceband.pdf"><h2><button>One Two Limited</button><a href="'+a+'PriceBand2.pdf">',"One Ltd")).toEqual([{kind:"price",url:a+"PriceBand.pdf"}]);
 let calls=0;
 await discover({upload:{simulation:true}} as CaseState,async()=>{calls++;return Buffer.alloc(0)});
 expect(calls).toBe(0);
});
it("parses spaced notice type with matching increments",()=>{
 const text="X".repeat(2100)+" Equity Shares of Meesho Limited (Comp any) PRICE BAND: ₹ 105 T O ₹ 1 1 1 PER EQUITY SHARE Minimum of 135 equity shares in mul tiples of 135 equity shares";
 expect(extractTerms([{page:1,text}],"Meesho Limited")).toMatchObject({floor:105,cap:111,lot:135});
});

it("handles wrapped limits and leaves exceptions unscored",()=>{
 const p=policy("Issuer exposure must not exceed INR\n9 crore\nBank holding < 1% unless waived");
 expect(p.rules[0]?.value).toBe(90000000);
 expect(p.rules[1]?.op).toBeUndefined();
});
