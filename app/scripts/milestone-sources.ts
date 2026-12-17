import fs from "node:fs";
import {ingestPdf} from "../src/lib/ingestion/pdf-pages";
import {extractTerms} from "../src/lib/ingestion/terms";

async function run(){
 const issuer="Milestone Gears Limited";
 const load=(n:string)=>ingestPdf("../data/raw/Milestone_"+n+".pdf");
 const price=await load("price");
 const terms={...extractTerms(price.pages,issuer),issuer,name:price.fileName,hash:price.sha256,pages:price.pageCount,
  owner:"JM Financial",asOf:"2026-12-07",ingestedAt:price.ingestedAt,url:"https://live.jmfl.com/od/UploadedFiles/2E8DA861-9776-4079-8818-23EEEDBDE07D.pdf#page=1"};
 const boa=await load("allotment"),add=await load("addendum");
 function page(d:typeof boa){
  const s=d.pages[0]!.text.replace(/\s+/g," ");
  if(!/Milestone Gears Limited/i.test(s))throw Error("Issuer mismatch "+d.fileName);
  return s;
 }
 const paragraph=page(boa).match(/THE OFFER COMPRISES A FRESH ISSUE OF .*?OTHER SELLING SHAREHOLDER/i)?.[0]??"";
 const counts=Array.from(paragraph.matchAll(/([\d,]+) EQUITY SHARES OF FACE VALUE/gi),m=>Number(m[1]!.replaceAll(",","")));
 const transfer=page(add).match(/Clarus Capital I.{0,60}transferred an aggregate of ([\d,]+) Equity Shares/i);
 const [fresh,ofs,...sellers]=counts;
 if(!transfer||!fresh||!ofs||sellers.length!==5||sellers.reduce((a,b)=>a+b,0)!==ofs||
 !/PROMOTER SELLING SHAREHOLDERS.*PROMOTER GROUP SELLING SHAREHOLDERS.*GAGANDEEP KAUR CHAWLA/i.test(paragraph))throw Error("Recheck seller split");
 const final={fresh,ofs,groupSold:ofs-sellers[4]!,transfer:Number(transfer[1]!.replaceAll(",","")),paragraph,hash:boa.sha256,addendumHash:add.sha256,
 url:"https://www.axiscapital.co.in/contents/Milestone%20Gears%20Limited-Basis%20of%20Allotment-1797309057.pdf",date:"2026-12-14"};
 fs.writeFileSync("src/lib/ingestion/milestone-sources.json",JSON.stringify({terms,final},null,2)+"\n");
 console.log(terms.floor,terms.cap,terms.lot,counts,final.transfer);
}
run().catch(e=>{console.error(e);process.exitCode=1});
