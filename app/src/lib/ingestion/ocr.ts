// Local OCR for pages with no text layer (the brief's scanned policy extract and price-band ads,
// and image-only pages inside the RHP). MuPDF (WebAssembly, AGPL) renders the page; Tesseract reads it.
// Free and runs on the bank's own machine; nothing leaves it except Tesseract's one-time language-data fetch.
import fs from "node:fs";
import path from "node:path";
import type { SourcePage } from "../extraction/verify-citation";

export interface OcrPage extends SourcePage {
  ocrConfidence: number; // Tesseract's mean word confidence, 0..100
}

export async function renderPdfPages(filePath: string|Buffer, pageNumbers: number[], scale = 2.5): Promise<{ page: number; png: Buffer }[]> {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(typeof filePath==="string"?fs.readFileSync(filePath):filePath, "application/pdf");
  const out: { page: number; png: Buffer }[] = [];
  for (const n of pageNumbers) {
    const page = doc.loadPage(n - 1);
    const [x,y,right,bottom]=page.getBounds();
    const zoom=Math.min(scale,2500/Math.max(right-x,bottom-y));
    const pix = page.toPixmap(mupdf.Matrix.scale(zoom, zoom), mupdf.ColorSpace.DeviceRGB, false, true);
    out.push({ page: n, png: Buffer.from(pix.asPNG()) });
    pix.destroy();
    page.destroy();
  }
  doc.destroy();
  return out;
}

export async function ocrImages(images: { page: number; png: Buffer }[], cacheDir = path.resolve(process.cwd(), ".ocr-cache")): Promise<OcrPage[]> {
  fs.mkdirSync(cacheDir, { recursive: true });
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { cachePath: cacheDir });
  try {
    const out: OcrPage[] = [];
    for (const img of images) {
      const { data } = await worker.recognize(img.png);
      out.push({ page: img.page, text: data.text.trim(), ocrConfidence: Math.round(data.confidence) });
    }
    return out;
  } finally {
    await worker.terminate();
  }
}

export async function ocrPdfPages(filePath: string, pageNumbers: number[], opts: { scale?: number; cacheDir?: string } = {}): Promise<OcrPage[]> {
  const images = await renderPdfPages(filePath, pageNumbers, opts.scale);
  return ocrImages(images, opts.cacheDir);
}
