import {expect,it} from "vitest";
import {proposeMissing} from "./assisted";
import {readNewRhp} from "./general";

it("keeps corroborated AI suggestions in review and rejects a fabricated page quote",()=>{
 const doc={fileName:"Example.pdf",sha256:"c".repeat(64),ingestedAt:"2025-01-01T00:00:00Z",pageCount:1,needsOcr:[],pages:[{page:1,text:"Red Herring Prospectus · Example Limited. Lower end of indicative range is 123 rupees per share."}]};
 const s=readNewRhp(doc,"Example Limited");
 // A locator alone is not a populated value.
 s.upload!.candidates.price_band_low={page:1,quote:"indicative range"};
 const reading={key:"price_band_low",page:1,quote:"Lower end of indicative range is 123 rupees per share.",value:null,numeric_value:123,found:true,period:"IPO",confidence:0.92};
 expect(proposeMissing(s,doc.pages,[{...reading,quote:"Unsupported text at 123."}])).toBe(s);
 const next=proposeMissing(s,doc.pages,[reading]);
 expect(next.upload?.candidates.price_band_low?.value).toBe(123);
 expect(next.exceptions).toEqual(s.exceptions);
 expect(next.fields).toEqual(s.fields);
 expect(proposeMissing(next,doc.pages,[reading])).toBe(next);
});
