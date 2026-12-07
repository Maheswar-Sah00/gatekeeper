# Gatekeeper: AUreka Theme 2 build

A copilot for AU Bank's DCM team. It reads an IPO offer document, drafts the IPO Working (Excel) and IC Note (Word) with a page citation for every fact, runs the Investment Policy as code, and keeps the recommendation locked until a maker has resolved every exception and a *different* checker approves. The AI proposes, code checks, people approve.

Design: `../DESIGN.md`. Brief, rubric and research: `../RESEARCH.md`, `../TRACK_DECISION.md`. Form text: `../SUBMISSION_FORM.md`. Deck: `../deck/Gatekeeper_AUreka.pdf` (source `../deck/deck.html`). Blind jury gallery: `../jury/gallery.md`.

## Results on the real Tonbo Imaging RHP (SEBI, Oct 2026, 554 pages)
- Hand-checked answer key, 32 fields (`../data/answer-key/`). Model alone: 9 wrong page citations across 3 runs (90 answers). With the code check: 0 wrong values reach the note in any run. Run 3: 32/32 correct, 25 verified on the page, 7 sent to the reviewer.
- Run 3: 48 pages selected by rules, ~40 s, $0.51.
- Ratio reconciliation with the RHP's printed ratios: EBITDA margin, revenue growth, PAT margin and issue size (₹852.18 cr at the ₹700 cap) match exactly; ROE and D/E differ only by definition (average vs closing equity; net vs gross debt) and are flagged.
- Risk checklist: revenue −22.7% YoY, ₹177.37m loss in Q1 FY27, P/E 78.8x at cap, pure OFS, promoter group 18.57%, largest customer 57.07% (FY25) / 54.74% (Q1 FY27) vs 13.78% (FY26), RHP p.29.

## Pipeline (a Mastra workflow, `src/lib/workflow/case-workflow.ts`)
| Stage | Where | AI? |
|---|---|---|
| Ingest: text per page + SHA-256, OCR of scanned pages | `src/lib/ingestion/` (pdf-parse, MuPDF + Tesseract.js) | no |
| Extract: value + page + verbatim quote | `src/lib/extraction/extract-fields.ts` (Claude, structured output) | **yes** |
| Verify: quote on page? value in quote? page correction | `src/lib/extraction/verify-citation.ts` | no |
| Fill gaps ([●] price band, anchor book) from provided snapshots in `data/snapshots/inbox`; live Exa + Firecrawl only if `GAPFILL_LIVE=1` | `src/lib/gapfill/` | proposes only; same code check |
| Analyse: ratios, 7 policy checks, limits, risk checklist | `src/lib/calc-engine/`, `src/lib/case/` | no |
| Maker review (suspends) → notify checker (Resend) → checker approval, four-eyes (suspends) → publish | `src/lib/case/case.ts`, `src/lib/notify/` | no |
| Source viewer: RHP page with the quote highlighted | `src/lib/ingestion/page-highlight.ts`, `/api/source` | no |
| Dictation (Deepgram), tracing + eval scores (Langfuse) | `/api/stt`, `src/lib/llm/trace.ts` | n/a |
| Hash-chained audit log; Excel / Word / audit export | `src/lib/audit/`, `src/lib/templates/` | no |
| Budget guard before every model call | `src/lib/llm/` (allowlist, token count, worst-case price, ledger, hard cap) | no |

Every third-party tool is optional: with no key, its stage is marked skipped on the timeline. Keys go in `.env.local` (see `.env.example`).

## Run it
```powershell
cd app
npm install
npm test                                  # 52 tests
npx tsx scripts/ingest-rhp.ts             # PDF -> data/processed/Tonbo_RHP.pages.json
npx tsx scripts/ocr-pages.ts              # OCR the scanned pages into it
npx tsx scripts/extract-rhp.ts            # Claude extraction (~$0.50; needs ANTHROPIC_API_KEY)
npx tsx scripts/reverify.ts               # re-run the code checks on saved runs, $0
npx tsx scripts/eval-answer-key.ts        # score runs against the answer key, $0
npx tsx scripts/reconcile-ratios.ts       # our ratios vs the RHP's printed ratios, $0
npx next dev -p 3100                      # reviewer UI at http://localhost:3100
```
`../deck/shots.ps1` walks the case through review, a refused self-approval and a checker approval for screenshots, then resets it. Reviewer names and rationales there are demo inputs; the promoter post-offer value is marked DEMO VALUE.

## Known gaps (prototype phase)
- The input package (price-band advert, anchor letter, exchange filings, policy extract) goes into `data/snapshots/inbox`; not yet run end to end.
- Internal limits and bid size are placeholders until AU supplies them; policy clause numbers are `§[TBD]` until the policy extract is available.
- The answer key was built by one person; it needs a second checker. Only one IPO tested.
- No login yet: reviewer names are typed, not authenticated.
- Exa, Firecrawl, Deepgram, Langfuse and Resend paths are written and type-checked but not run live (no keys yet).
