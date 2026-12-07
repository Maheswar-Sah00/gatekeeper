// Show the reviewer the real page, with the cited sentence highlighted (brief, Task 2: "show the page image
// or source excerpt wherever table extraction is uncertain"). MuPDF renders the page and finds the quote's
// position on it; nothing leaves the machine.
import fs from "node:fs";

export interface Box { x: number; y: number; w: number; h: number } // fractions of the page, 0..1
export interface PageView { png: Buffer; boxes: Box[]; matched: "quote" | "partial" | "value" | "none" }

type MuDoc = { loadPage(i: number): MuPage; countPages(): number };
type MuPage = {
  getBounds(): number[];
  search(needle: string): number[][][];
  toPixmap(m: unknown, cs: unknown, alpha: boolean, annots: boolean): { asPNG(): Uint8Array; destroy(): void };
  destroy(): void;
};

let cached: { file: string; doc: MuDoc; mupdf: typeof import("mupdf") } | null = null;
async function open(file: string) {
  if (cached?.file === file) return cached;
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(fs.readFileSync(file), "application/pdf") as unknown as MuDoc;
  cached = { file, doc, mupdf };
  return cached;
}

const words = (s: string) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

/** Candidate needles, most specific first: whole quote, then overlapping 6-word windows, then the value. */
export function needles(quote: string, value: string | null): { text: string; kind: PageView["matched"] }[] {
  const out: { text: string; kind: PageView["matched"] }[] = [];
  const w = words(quote);
  if (w.length) out.push({ text: w.join(" "), kind: "quote" });
  for (let i = 0; i + 6 <= w.length; i += 3) out.push({ text: w.slice(i, i + 6).join(" "), kind: "partial" });
  if (value && value.trim().length >= 3) {
    const v = value.trim();
    const n = Number(v.replace(/,/g, ""));
    const forms = new Set([v]);
    if (Number.isFinite(n)) {
      const dp = (v.split(".")[1] ?? "").length;
      for (const loc of ["en-IN", "en-US"]) forms.add(Math.abs(n).toLocaleString(loc, { minimumFractionDigits: dp, maximumFractionDigits: dp }));
    }
    for (const f of forms) out.push({ text: f, kind: "value" });
  }
  return out;
}

export async function pageView(file: string, pageNo: number, quote: string, value: string | null, scale = 1.6, jpeg = false): Promise<PageView> {
  const { doc, mupdf } = await open(file);
  if (pageNo < 1 || pageNo > doc.countPages()) throw new Error(`page ${pageNo} out of range`);
  const page = doc.loadPage(pageNo - 1);
  try {
    const [x0, y0, x1, y1] = page.getBounds() as [number, number, number, number];
    const W = x1 - x0, H = y1 - y0;
    let boxes: Box[] = [];
    let matched: PageView["matched"] = "none";
    const partialHits: Box[] = [];
    for (const n of needles(quote, value)) {
      const hits = page.search(n.text);
      if (!hits.length) continue;
      const bx = hits.flat().map((q) => {
        const xs = [q[0]!, q[2]!, q[4]!, q[6]!], ys = [q[1]!, q[3]!, q[5]!, q[7]!];
        const l = Math.min(...xs), t = Math.min(...ys);
        return { x: (l - x0) / W, y: (t - y0) / H, w: (Math.max(...xs) - l) / W, h: (Math.max(...ys) - t) / H };
      });
      if (n.kind === "quote") { boxes = bx; matched = "quote"; break; }
      if (n.kind === "partial") { partialHits.push(...bx); continue; }
      if (!partialHits.length) { boxes = bx; matched = "value"; break; }
    }
    if (matched === "none" && partialHits.length) { boxes = partialHits; matched = "partial"; }
    const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    const png = Buffer.from(jpeg ? (pix as unknown as { asJPEG(q: number, inv: boolean): Uint8Array }).asJPEG(80, false) : pix.asPNG());
    pix.destroy();
    return { png, boxes, matched };
  } finally {
    page.destroy();
  }
}
