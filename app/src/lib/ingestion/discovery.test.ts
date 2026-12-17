import {it,expect} from "vitest";
import {findLinks,noticeCalendar} from "./discovery";
it("withholds ambiguous or impossible calendar readings",()=>{
 const check=(t:string)=>noticeCalendar(t,"price","2025-12-03","2025-12-17");
 const t="BID/OFFER OPENS ON : WEDNESDA Y , DECEMBER 3, 2025 Date: November 27, 2025";
 expect(check(t)).toBe("2025-11-27");
 expect(check(t+" Date: November 28, 2025")).toBeUndefined();
 expect(check(t+" Bid/Issue opens on 4 December 2025")).toBeUndefined();
 expect(noticeCalendar("Date: February 30, 2025","anchor","2025-03-02","2025-12-17")).toBeUndefined();
 expect(noticeCalendar("Date: 2 December 2025","anchor","2025-12-02","2025-12-01")).toBeUndefined();
});
it("keeps separate legal names and rejects encoded subpaths",()=>{
 const html='<h2><button>AB Limited</button><a href="https://www.axiscapital.co.in/contents/priceband.pdf"><a href="https://www.axiscapital.co.in/contents/sub%2Fpriceband.pdf">';
 expect(findLinks(html,"A B Limited")).toHaveLength(0);
 expect(findLinks(html,"AB Ltd.")).toHaveLength(1);
});

it("finds later documents without treating abbreviated or draft documents as final",()=>{
 const paths=["Basis of Allotment","Basis for Offer Price","Prospectus","Abridged Prospectus","Draft Red Herring Prospectus","Revised Price Band","Anchor Letter"];
 const html="<h2><button>AB Limited</button>"+paths.map(p=>"<a href='/contents/"+p+".pdf'>").join("");
 expect(findLinks(html,"AB Ltd.").map(l=>l.kind)).toEqual(["basis of allotment","basis of offer price","prospectus","amendment","anchor"]);
});
