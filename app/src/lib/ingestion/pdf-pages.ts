// Split a text-layer PDF into numbered pages. Pages with little or no text are reported so they
// can go to OCR (the brief's scanned policy extract and price-band ads) instead of being silently skipped.
import fs from "node:fs";
import { createHash } from "node:crypto";
// pdf-parse's index.js runs a self-test when imported directly; the lib entry does not.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (buf: Uint8Array, opts?: object) => Promise<{ numpages: number }> = require("pdf-parse/lib/pdf-parse.js");
import type { SourcePage } from "../extraction/verify-citation";

export interface IngestedDocument {
  fileName: string;
  sha256: string;
  ingestedAt: string;
  pageCount: number;
  pages: SourcePage[];
  parser?:"PDF.js"|"MuPDF";
  scanned?:number[];
  needsOcr: number[]; // page numbers with no usable text layer
}

interface TextItem { str: string; transform: number[] }

export async function ingestPdf(filePath: string, fileName = filePath.split(/[\\/]/).pop()!): Promise<IngestedDocument> {
  return readPdfBuffer(fs.readFileSync(filePath),fileName);
}
export async function readPdfBuffer(buf:Buffer,fileName:string):Promise<IngestedDocument>{
  const pages: SourcePage[] = [];
  // Buffer.slice aliases memory, unlike Uint8Array.slice. Give PDF.js its own
  // unpooled bytes so a parser can never change the bytes we hash and store.
  let parser:IngestedDocument["parser"]="PDF.js";
  try{
  const parsed=await pdfParse(new Uint8Array(buf), {
    max: 0,
    pagerender: async (pageData: { pageNumber: number; getTextContent: (o: object) => Promise<{ items: TextItem[] }> }) => {
      const tc = await pageData.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false });
      let lastY: number | null = null;
      let text = "";
      for (const item of tc.items) {
        const y = item.transform[5]!;
        text += lastY === null || Math.abs(y - lastY) < 2 ? (text && !text.endsWith(" ") ? " " : "") + item.str : "\n" + item.str;
        lastY = y;
      }
      pages.push({ page: pageData.pageNumber, text: text.trim() });
      return text;
    },
  });
  if(!parsed.numpages||parsed.numpages!==pages.length)throw Error("Incomplete page set");
  }catch{
    const mupdf=await import("mupdf");
    const pdf=mupdf.Document.openDocument(buf,"application/pdf");
    try{
      if(pdf.needsPassword()||!pdf.countPages()||pdf.countPages()>2000)throw Error("Unsupported PDF");
      parser="MuPDF";
      pages.length=0;
      for(let index=0;index<pdf.countPages();index++){
        const page=pdf.loadPage(index);
        try{
          const layer=page.toStructuredText("preserve-whitespace");
          try{pages.push({page:index+1,text:layer.asText().trim()})}
          finally{layer.destroy()}
        }finally{page.destroy()}
      }
    }finally{pdf.destroy()}
  }
  pages.sort((a, b) => a.page - b.page);
  return {
    fileName,parser,
    sha256: createHash("sha256").update(buf).digest("hex"),
    ingestedAt: new Date().toISOString(),
    pageCount: pages.length,
    pages,
    needsOcr: pages.filter((p) => p.text.replace(/\s/g, "").length < 40).map((p) => p.page),
  };
}
