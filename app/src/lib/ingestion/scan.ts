import fs from "node:fs";
import {ocrImages,renderPdfPages} from "./ocr";
import {readPdfBuffer} from "./pdf-pages";

// Only recover policy text. An OCR reading alone cannot substantiate an offer term.
export async function readUpload(bytes:Buffer,name:string){
 const doc=await readPdfBuffer(bytes,name);
 if(!doc.needsOcr.length||doc.pageCount>12||!fs.existsSync(".ocr-cache/eng.traineddata"))return doc;
 const first=doc.pages[0]?.text??"";
 if(!doc.needsOcr.includes(1)&&!/investment policy/i.test(first))return doc;
 try{
  const scans=await ocrImages(await renderPdfPages(bytes,doc.needsOcr.slice(0,4)));
  const title=scans.find(s=>s.page===1)?.text??first;
  if(!/investment policy/i.test(title)||/red herring prospectus/i.test(title))return doc;
  for(const scan of scans){
   const page=doc.pages.find(p=>p.page===scan.page);
   if(page&&scan.text){page.text=scan.text;(doc.scanned??=[]).push(scan.page)}
  }
 }catch{throw Error("No readable scan. Check local OCR or upload a searchable PDF.")}
 return doc;
}
