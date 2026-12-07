// GET /api/source?key=<field key> → the cited RHP page as an image plus highlight boxes for the quote.
import path from "node:path";
import { NextResponse } from "next/server";
import { loadCase } from "@/lib/case/store";
import { pageView } from "@/lib/ingestion/page-highlight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAW_DIR = path.resolve(process.cwd(), "../data/raw");

export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const s = loadCase();
  const f = s.fields.find((x) => x.key === key);
  if (!f) return NextResponse.json({ error: "unknown field" }, { status: 404 });
  const m = /^p\.(\d+)/.exec(f.record.pageOrSection ?? "");
  if (!m) return NextResponse.json({ error: "no page cited for this field", source: f.record.pageOrSection }, { status: 404 });
  const page = Number(m[1]);
  const v = await pageView(path.join(RAW_DIR, s.sourceFile), page, f.quote ?? "", f.record.value === null ? null : String(f.record.value));
  return NextResponse.json({
    key, field: f.record.fieldName, page, quote: f.quote, matched: v.matched, boxes: v.boxes,
    image: `data:image/png;base64,${v.png.toString("base64")}`,
  });
}
