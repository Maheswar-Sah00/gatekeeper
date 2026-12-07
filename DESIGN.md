# Gatekeeper: end-to-end product and engineering design

## 1. The problem, in one sentence
An AU Bank DCM analyst has about four days to turn a 554-page prospectus into an investment decision the IC can trust. Today every number is copied and traced by hand, and nobody can prove afterwards where a figure came from or who changed it.

## 2. What is unique (what nobody else in this theme does)
1. **Click any number, see it on the real page.** The fact opens the actual RHP page with the sentence highlighted. If the sentence is not there, the screen says so and the field is flagged. (Brief Task 2: "show the page image or source excerpt".)
2. **The model is checked by code, not trusted.** Value, page and quote are proposed by AI; code confirms the quote is on that page and contains the value, and corrects a wrong page number when the sentence is found elsewhere. Across three runs on Tonbo, the model alone would have put 9 wrong citations into the note; with the check, none (§8).
3. **Gaps are filled from the next source, with a timestamp, not guessed.** When the RHP says [●] (price band, post-offer holding), an agent goes to the next source in the brief's hierarchy (exchange filing, price-band advert, anchor intimation), saves a dated, hashed snapshot and proposes the value with that citation. The reviewer accepts or rejects it. See §6.
4. **Maker–checker built in.** The analyst who prepared the working cannot approve it; a second person must. Enforced on the server and logged.
5. **Policy as code with a locked conclusion.** The 7 mandatory checks and the limits run as code; any missing input gives "manual review", and the recommendation stays locked until every exception is resolved.
6. **Tamper-evident trail.** Every action is hash-chained; editing any past entry breaks the chain, and the exported audit log carries the check.

## 3. People
| Person | Role in the flow | What they need |
|---|---|---|
| **Analyst (maker)**, DCM team | Runs the case, resolves exceptions, drafts | Speed; never retype a number; see the page instantly |
| **Head of DCM (checker)** | Reviews and approves the pack | Confidence that every number is traced; see what was changed and why |
| **IC member** | Reads the note, asks questions in the meeting | Short, sourced answers; the risks up front |
| **Audit / compliance** | Later review | Who changed what, when, why; proof nothing was edited after approval |

## 4. Journey (Tonbo Imaging, live)
| Step | Screen | Who | What happens | Time target |
|---|---|---|---|---|
| 1 | Deal inbox | Analyst | Tonbo card: "Anchor book in 3 days". Opens the case | — |
| 2 | Intake | Analyst | Drops the RHP; record: doc ID, type, version, owner, confidentiality, SHA-256, time. Scanned pages OCR'd | < 1 min |
| 3 | Extraction | System | 45 of 554 pages selected; AI proposes 30 facts with page + quote; code verifies | ~20 s |
| 4 | Gap filling | Agent | For [●] fields: fetch exchange filing / advert snapshot, propose value with source + timestamp | ~1 min |
| 5 | Review workspace | Analyst | Works the exception queue; each one opens the page with the highlight; accepts / corrects with a reason | ~10–15 min |
| 6 | Policy + metrics | System | 7 checks + limits, ratios with formulas, risk checklist | instant |
| 7 | Approval | Head of DCM | Reads the pack and the change log; writes the recommendation; approves (four-eyes) | ~5 min |
| 8 | Outputs | System | IPO Working (Excel), IC Note (Word), exception report, audit log; pack sent to IC | instant |

## 5. Screens
1. **Deal inbox**: cards per IPO with countdown to anchor book, stage, open exceptions.
2. **Intake**: documents table with the brief's metadata; public snapshots with retrieval time.
3. **Review workspace** (built): exception queue, fields table with status, source viewer with highlight, policy checks, metrics, risk checklist, approval.
4. **IC pack preview**: the note's sections with labels EXTRACTED / CALCULATED / AI NARRATIVE and sources.
5. **Audit and versions**: chain status, change log (before → after, who, why), regenerate.

## 6. Where third-party tools fit
Every tool below has one job a judge can see. Each is optional: without its key the feature switches off and the timeline says so, and the core (verify, policy, gate, audit) never depends on it.

| Step | Tool (YC batch, verified on ycombinator.com) | What it does here | What the judge sees | Data leaving the bank |
|---|---|---|---|---|
| Orchestration | **Mastra** (W25), open-source library | The case is a workflow: ingest → extract → gap-fill → analyse → **suspend for maker** → notify → **suspend for checker** → publish | The timeline strip: "⏸ Maker clears exceptions", then "⏸ Checker approves (four-eyes)" | None, runs inside the app |
| Gap-filling: find | **Exa** (S21) | Searches only approved domains (NSE, BSE, SEBI, issuer, BRLMs, registrar, rating agency, approved portals) for the facts the RHP leaves as [●] | "Agent found ₹700 on bseindia.com (exchange filing, rank 2), retrieved 13:52" | Search query only (issuer name), no internal data |
| Gap-filling: snapshot | **Firecrawl** (S22), self-hostable (AGPL) | Takes the page as a snapshot, saved with timestamp and SHA-256, never edited (brief Task 1) | Snapshot list with retrieval time and hash; quote checked by code against it | Public URL only |
| Dictation | **Deepgram** (W16), Nova-3 multilingual | Reviewer speaks the rationale or recommendation (English, Hindi, Hinglish); text lands in the box for editing | 🎙 Dictate on each exception and on the approval | Short audio clip of the reviewer's reason |
| Observability + proof | **Langfuse** (W23), open source, self-hostable | Every Claude call traced with model, tokens, cost; answer-key eval posted as scores | Trace list per case; score "wrong values reaching the note: model alone 9 → Gatekeeper 0" | Metadata and model output (self-host for production) |
| Notification | **Resend** (W23) | Emails the checker when the maker is done, and the approval with the audit head hash | Email lands with a link to the case | Subject + link, no figures |
| Extraction | **Claude** (Anthropic; Bedrock in AU's AWS for production) | Proposes value + page + quote | — | 48 public RHP pages |

**Considered and not used (with reason):**
- **Extend (W23) / Reducto (W24)**: bounding-box citations and table parsing. We built page highlighting locally with MuPDF, so their main visible gain is already on screen; they stay the production option for complex tables (Reducto as a second parser whose disagreements become exceptions).
- **Trigger.dev (W23) / Hatchet (W24)**: durable workflows with human wait tokens. Same idea as Mastra but need a hosted service or a separate worker; Mastra runs in-process with no account. Hatchet is the production pick if AU wants SOC 2 on every plan.
- **AssemblyAI (S17)**: equally good Hindi STT; Deepgram chosen for the larger free credit.
- **Bolna (F25)**, **Vapi (W21)**, **Retell (W24)**: voice agents that phone the approver. Rejected: approvals at a bank go through logged-in systems; reading deal figures over third-party telephony is a risk, and Hindi number pronunciation problems are reported.
- **TTS for a spoken IC brief**: rejected as gimmick; a spoken answer cannot show the page citation, which is the product's core.
- **Stack Auth / Hexclave (S24)**: roles. Maker–checker is enforced in our own code; a vendor adds nothing a judge can see.
- **Helicone (W23)**: acquired, maintenance mode. **Fintool, Fira, Trellis, Chunkr cloud**: acquired or pivoted. **Tensorlake, Unstract, Knock, Inngest, Cartesia**: not YC.
- **Alpha Vantage (S18), Financial Datasets (S26), Finbar (W25)**: no reliable Indian fundamentals; peers come from the RHP's own "Basis for Offer Price" table instead.

## 7. Engineering
- **Stack**: Next.js 15 (App Router) + TypeScript; server routes own all state changes; vitest.
- **Trust boundary**: the model only proposes. Verification, maths, policy, gate, maker–checker and audit are deterministic code with tests.
- **Data**: case state as JSON per deal (prototype); production → Postgres with row-level confidentiality.
- **Cost control**: every model call priced first and refused over the cap (`src/lib/llm/`).
- **Deployment for a bank**: model via Claude on Amazon Bedrock in AU's AWS account; OCR and page rendering run locally; third-party services only where self-hostable or on public data (§6).

## 8. Proof (measured, not claimed)
Answer key: `data/answer-key/Tonbo_RHP.answer-key.json` (32 fields, each checked against the RHP page text; to be re-checked by a second person). Eval: `npx tsx app/scripts/eval-answer-key.ts` ($0).

| Run | Fields correct | Findable fields missed | Wrong value or page that would reach the note: **model alone** | **with Gatekeeper** | Sent to reviewer |
|---|---|---|---|---|---|
| 1 | 27/28 (96.4%) | 1 | 1 | **0** | 3 |
| 2 | 29/30 (96.7%) | 1 (auditor qualifications: retrieval rule missed p.445) | 8 (wrong pages) | **0** (5 pages corrected by code, rest routed) | 3 |
| 3 (fixed retrieval, 32 fields) | 32/32 (100%) | 0 | 0 | **0** | 3 |

Headline: across 90 field answers, the model alone would have put **9 wrong citations** into the IC note; with Gatekeeper's code check, **none**.

Analyst catch the checklist now makes: the largest customer was 13.78% of revenue in FY26, but **57.07% in FY25 and 54.74% in the June 2026 quarter** (RHP p.29). A latest-year-only view hides it.

## 9. What a judge can check in five minutes
1. Click any number → the RHP page opens with the sentence highlighted.
2. Try to approve with open exceptions → refused (HTTP 422). Approve as the maker → refused (four-eyes).
3. Edit any past audit entry in the JSON → `chainIntact: false`.
4. Run the eval → the table above.
