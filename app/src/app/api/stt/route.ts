import {scoped} from "@/lib/review-scope";
import {access} from "@/lib/access";
// POST audio (webm/ogg from the browser mic) → transcript. Deepgram (YC W16) Nova-3, language "multi"
// handles English, Hindi and code-switched Hinglish. The text lands in the rationale box for the reviewer
// to edit; it is never submitted on its own.
import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function handlePOST(req: Request) {
  const identity=access(req,"write");
  if(identity instanceof Response)return identity;

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return NextResponse.json({ error: "Dictation is off: DEEPGRAM_API_KEY is not set." }, { status: 503 });
  const audio = Buffer.from(await req.arrayBuffer());
  if (audio.length < 1000) return NextResponse.json({ error: "No audio recorded." }, { status: 400 });
  if (audio.length > 10 * 1024 * 1024) return NextResponse.json({ error: "Recording too long." }, { status: 413 });
  const r = await fetch("https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true&numerals=true", {
    method: "POST",
    headers: { authorization: `Token ${key}`, "content-type": req.headers.get("content-type") ?? "audio/webm" },
    body: audio,
  });
  const j = (await r.json()) as { results?: { channels?: { alternatives?: { transcript?: string; confidence?: number }[] }[] }; err_msg?: string };
  if (!r.ok) return NextResponse.json({ error: `Deepgram ${r.status}: ${j.err_msg ?? "error"}` }, { status: 502 });
  const alt = j.results?.channels?.[0]?.alternatives?.[0];
  return NextResponse.json({ transcript: alt?.transcript ?? "", confidence: alt?.confidence ?? null });
}

export const POST=scoped(handlePOST);
