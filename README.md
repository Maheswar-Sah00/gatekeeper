<div align="center">

<img src="docs/banner.png" alt="Gatekeeper" width="100%">

# Gatekeeper

**Review IPO evidence, compare bids and regenerate a consistent working and IC draft.**

[![Live demo](https://img.shields.io/badge/Live_demo-open-f2622e?style=for-the-badge)](https://maheswar-sah00.github.io/gatekeeper/)
[![Deck](https://img.shields.io/badge/Deck-PDF-ffb347?style=for-the-badge)](https://maheswar-sah00.github.io/gatekeeper/deck/Gatekeeper_AUreka.pdf)
[![Tests](https://img.shields.io/badge/tests-vitest-9ad99a?style=for-the-badge)](#run-it-locally)

AUreka 2026 · Theme 2: AI-powered IPO Note and Investment Working automation · built on the real Tonbo Imaging RHP (554 pages, SEBI)

</div>

---

## Railway and Groq

Use the [server setup guide](app/RUNBOOK.md#railway) to deploy the full application. Optional Groq extraction suggests missing readings from public RHP text. Uploaded documents and reviewer accounts belong outside the repository. See [generic extraction results](app/benchmark-results.md) for the separate, unassisted benchmark.

## Local deal inbox and review stages

Open /inbox on the local server for Tonbo and Milestone. The inbox reads the two local case files. It does not poll exchanges. Use the issuer link to inspect notices, save a bid and review exceptions. History is local and revision specific. The static site supports the Tonbo replay only.

Run `npm run milestone` from app to read the stored price notice, addendum, basis of allotment and 543-page RHP. This regenerates the Milestone notice data and draft files under data/reviews/milestone-replay. The original seed is preserved unless explicitly refreshed. Rebuild the server after changing bundled notices. The parser uses the layout of these editions. New prospectuses require validation.

For Milestone, accept both notices and expand Final allotment in Filings to export a separate retrospective draft. This requires all three allotment fields to be unresolved in the original case. It uses the December 3 transfer and December 14 basis of allotment. The shareholding calculation assumes no other transfers. Original bid evidence remains unchanged.

## Internal exposure screening

Use the local Policy tab after accepting the price notice and saving a comparison. Download the JSON input, enter balances in rupees before the proposed bid and cite the internal report and page. Set issuer, annual and aggregate exposure limits and used amounts, plus the group's used amount. Preview the remaining amounts at each price. Attach only data authorised for local storage. The audit log and prior versions retain the balances. Use a separate private directory via GATEKEEPER_REVIEW_DIR for tests.

The provisional screen adds the greater cash requirement to each existing balance. Its group limit is ₹50 crore. Bid sizing retains its own hypothetical ceilings. Saving another comparison retires the snapshot. Exposure inputs cannot establish signed policy, current bank ownership, public float or rating outlook. Real cases stay in draft. The app has no authenticated reviewer identities or production authorisation.

## Try the local prototype

1. Start the local app using the instructions below. Open **Filings** to compare the lead manager’s price-band notice with the BSE anchor letter. Review each source and record a reason to include it in the draft. Enter a reviewer name and open **Facts** to inspect the original page of an extracted figure. **Needs you** records the rationale and evidence locator for manual corrections.
2. Open **Bid sizing**. Compare a fixed cash budget with a fixed number of lots at floor and cap. The example uses illustrative terms and four remaining ceilings in rupees. The smallest ceiling is shown even when several tie. Changing the model does not select a bid or modify filing evidence.
3. Save the comparison. Tonbo scenarios show a separate historical comparison using the FY2026 diluted EPS table on PDF page 146. Four consolidated peers are comparable. The standalone peer is marked excluded. The financial working also reports market cap divided by restated profit, a different valuation basis.
4. Open **Market** to preview fictional allocations or download the input format. Supply an approved JSON snapshot with its own dates, issuer and document locators. Anchors and peers can be submitted separately or together. A new import replaces the previous snapshot. The app checks arithmetic and metadata, and relies on the reviewer to confirm the underlying document.
5. Download Excel, Word, the exceptions CSV and audit JSON. Excel recalculates supported metrics and bid scenarios. Policy, market and exception rows are frozen at export. A saved change clears any earlier approval. On the local server use **Audit log** to retrieve a previous working after another edit.

## Evidence available in this version

| Source | Use | Coverage |
|---|---|---|
| [Tonbo price band](https://live.jmfl.com/od/UploadedFiles/1ACACE31-A0DB-415D-B763-B1A5992D36D6.pdf#page=1) | Manually transcribed reference card with record digest | ₹665 floor, ₹700 cap and 21 shares per lot |
| [Tonbo anchor intimation](https://www.bseindia.com/downloads/UploadDocs/Notices/Attach/AnchorIntimationLetter%24043bc1d8-35cb-4a88-aa42-389c8342f730.pdf) | PDF text parser and primary table reconciliation | 43 allocation rows, 3,648,013 shares at ₹700 |
| [Milestone Gears anchor intimation](https://www.bseindia.com/downloads/UploadDocs/Notices/Attach/Anchor_Intimation%24a879169b-df42-4cdc-9739-b374f2d7fa3b.pdf) | Second issuer parser check and read-only comparison | 25 allocation rows, 13,175,673 shares at ₹222 |

The bundled anchor records in app/src/lib/ingestion/letters.json include source hashes and retrieval times. Concentration uses allocation rows. Multiple schemes may belong to one institution. Annexure rows repeating the primary table are excluded. The full allotment announcement published later is excluded from the pre-bid analysis.

Use **Filings → Import a notice PDF** on the local server to preview a matching issuer's English price-band notice or anchor letter. Include a notice date and source organization. Supported files have up to 25 pages and 12 MB. Up to eight scanned pages may use the local English OCR cache. Scanned layouts and unsupported formats can require manual review. The server retains uploads under its private review directory, including unaccepted files. The preview is separate from the case until accepted. Changes to the price band retire prior scenarios. Static builds provide reference cards only.

## Reproducible demo

Use the original case, accept each matching filing after inspection and review the separate suggested RHP readings at PDF pages 89, 139 and 445. Compare a ₹70,000,000 budget across the accepted terms. At ₹700, 4,761 lots represent 99,981 shares. Excel contains a separate allocation sheet with row-level source pages, weights, cash and a reconciliation check. Do not infer a company-level holding limit from anchor participation.

## Review boundaries

The real Tonbo filing stays in draft review until the actual policy clauses and exposure evidence can be incorporated. UC2 thresholds are preliminary screening rules. Names are typed, and the maker–checker approval path is simulated. Cases with missing inputs, breached checks or damaged audit chains cannot receive a simulated approval. AU's published anchor participation analysis concerns other investors in the book.

The server uses the saved extraction as a seed. Local edits are stored separately in ignored data/reviews. Use GATEKEEPER_REVIEW_DIR for isolated tests. The review store separates two cases on one host. The static build stores its current case in the browser and renders current downloads there. Historical workbook retrieval requires the server. Review emails require explicit ENABLE_REVIEW_EMAIL=1 as well as credentials. Do not enter confidential documents into the public demo.

## Product priorities

In the treasury briefing the team described combining public data with internal constraints, transferring information to Excel and converting floor-based figures to cap-based scenarios. These workflows drive the prototype. Time savings and generalization across issuers require a separate timed evaluation and held-out filings.

## Architecture

<img src="docs/architecture.png" alt="Gatekeeper architecture: inputs, local reading, Claude extraction, code checks, maker and checker, outputs" width="100%">

<details>
<summary><b>Detailed flow (Mermaid)</b></summary>

```mermaid
flowchart TB
  subgraph IN["Inputs"]
    RHP["RHP PDF<br/>554 pages"]
    SNAP["Provided snapshots<br/>price-band ad, NSE/BSE,<br/>anchor letter"]
    POL["Investment Policy<br/>+ exposure book"]
  end

  subgraph ING["Ingest · local"]
    TXT["Text per page<br/>+ SHA-256"]
    OCR["OCR scanned pages<br/>MuPDF + Tesseract"]
    SEL["Page selection<br/>rules, 48 of 554"]
  end

  subgraph EXT["Extract and verify"]
    LLM["Claude<br/>value + page + quote<br/><i>Bedrock in production</i>"]
    VER["Citation check · code<br/>quote on page? value in quote?<br/>page correction"]
  end

  subgraph GAP["Fill [●] gaps"]
    INBOX["Snapshot inbox<br/>dated + hashed"]
    WEB["Exa + Firecrawl<br/><i>only if the bank allows</i>"]
    REC["Reconcile<br/>agreed / conflict"]
  end

  subgraph CALC["Analyse · code, no AI"]
    RAT["Ratios<br/>formulas shown"]
    PCHK["7 policy checks<br/>+ limits"]
    RISK["Risk checklist<br/>every period"]
  end

  subgraph HUM["People"]
    MAK["Maker clears exceptions<br/>dictation: Deepgram"]
    NOTE["Notify checker<br/>Resend"]
    CHK["Checker approves<br/>four-eyes, server-enforced"]
  end

  subgraph OUT["Outputs"]
    XLS["IPO Working · Excel"]
    DOC["IC Note · Word"]
    EXR["Exception report"]
    AUD["Audit log<br/>SHA-256 hash chain"]
  end

  RHP --> TXT --> OCR --> SEL --> LLM --> VER
  SNAP --> INBOX --> REC
  WEB -.-> REC
  REC --> VER
  VER --> RAT & PCHK & RISK
  POL --> PCHK
  RAT & PCHK & RISK --> MAK --> NOTE --> CHK
  CHK --> XLS & DOC & EXR & AUD

  classDef ai fill:#3a1f12,stroke:#f2622e,color:#ffe3c9
  classDef code fill:#1c1c1f,stroke:#ffb347,color:#fafafa
  classDef person fill:#2a1420,stroke:#d6336c,color:#ffd6e5
  classDef input fill:#141416,stroke:#6b6b73,color:#edf2f4
  class LLM,WEB ai
  class TXT,OCR,SEL,VER,INBOX,REC,RAT,PCHK,RISK,XLS,DOC,EXR,AUD code
  class MAK,NOTE,CHK person
  class RHP,SNAP,POL input
```

</details>

**Orchestration.** The whole case is one [Mastra](https://mastra.ai) workflow of eight stages: ingest, extract, fill gaps, analyse, maker review, notify checker, checker approval, publish. The two human stages suspend the run until a person acts. **Guard rails around the model:** an allowlist of models, a price check before every call, a hard budget cap in code, and every call traced in Langfuse.

| Layer | Where | AI? |
|---|---|---|
| Text per page, SHA-256, OCR | `app/src/lib/ingestion/` | no |
| Value + page + verbatim quote | `app/src/lib/extraction/extract-fields.ts` | **Claude** |
| Citation check and page correction | `app/src/lib/extraction/verify-citation.ts` | no |
| Gap-fill from snapshots, reconcile | `app/src/lib/gapfill/` | proposes only |
| Ratios, policy checks, limits | `app/src/lib/calc-engine/`, `app/src/lib/case/` | no |
| Gate, resolve, maker–checker approve | `app/src/lib/case/case.ts` | no |
| Workflow | `app/src/lib/workflow/case-workflow.ts` | no |
| Hash-chained audit log | `app/src/lib/audit/` | no |
| Excel and Word outputs | `app/src/lib/templates/` | no |
| Budget guard and tracing | `app/src/lib/llm/` | no |

### Startup tools, each with one job

| Tool | YC | Job | Leaves the bank |
|---|---|---|---|
| Mastra | W25 | Runs the case; pauses for the maker, then the checker | Nothing: runs inside the app |
| Exa | S21 | Finds facts the RHP leaves as [●], on approved domains only | Off unless the bank allows live fetch |
| Firecrawl | S22 | Saves each fetched page as a dated, hashed snapshot | Off unless the bank allows live fetch |
| Deepgram | W16 | Dictated reasons in English or Hindi | A short audio clip |
| Langfuse | W23 | Cost, tokens and answer-key scores for every call | Metadata; self-hostable |
| Resend | W23 | Emails the checker when the case is ready | A link, no figures |

Each tool is optional. Without its key the stage is marked skipped on the timeline; verification, policy, the gate and the audit log never depend on a third party.

## Results on Tonbo Imaging’s RHP

The benchmark checks **saved extraction records** against one builder-labelled RHP. It uses the same 28 findable fields and four expected absences for all runs. An omitted field counts against coverage even when an older extraction schema lacked it.

| Run | Values matched | Explicit absences correct | Raw pages outside key / found | Final pages outside key / accepted | Checked coverage | Found values referred |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 23/28 | 4/4 | 1/23 | 1/20 | 19/28 | 3 |
| 2 | 25/28 | 4/4 | 8/25 | 0/22 | 22/28 | 3 |
| Latest | 28/28 | 4/4 | 0/28 | 0/25 | 25/28 | 3 |

The latest run matched all 28 findable values under the answer key’s numerical and text matching rules. **25/28 (89.3%) passed automated checks.** Issue type, auditor qualifications and objects of the offer still required review. The remaining four key entries represent unavailable RHP values, including price-band limits.

Run 1 has one accepted page outside the key. PDF page 396 contains the reported total borrowings of ₹1,160.64 million, while the answer key lists pages 92 and 432. Keep this discrepancy visible until an independent reviewer checks the period and table context.

From the app directory, run `node scripts/eval-answer-key.ts` on Node 22.18+ for the offline report. Add `--json` for field-level details. No model, API key or telemetry is involved.

- Checked coverage requires a verified record, matching value and catalogue unit, expected source file, final PDF page in the key, quote on that page and consistent proposal verification. The report joins records by field label and reads the stored corrected page independently.
- Text matches use key terms. This test does not independently establish every fiscal period, table column, narrative claim or exported citation. The key needs a second reviewer. The result cannot establish accuracy across all mandatory fields or other issuers.
- The latest saved extraction took 40 seconds and cost about $0.51 for 48 selected pages. It excludes downstream review and draft preparation.
- `app/scripts/reconcile-ratios.ts` compares financial figures separately. Open Policy → RHP comparison to check six FY2026 ratios at printed precision. The reference figures and supplemental inputs are transcribed for the Tonbo document fingerprint. Page 397 reports 0.03× capital gearing using ₹177.80m net debt. Page 432 uses ₹774.31m for net debt / EBITDA. The two definitions are kept separate.

## Run it locally

```powershell
cd app
npm install
npm test                         # unit and export integration tests
npm run dev -- -p 3100           # http://localhost:3100
```

Copy `app/.env.example` to `app/.env.local` and add keys to switch tools on. Without any key the app runs on the saved extraction.

<details>
<summary><b>All scripts</b></summary>

```powershell
npx tsx scripts/ingest-rhp.ts        # PDF -> text per page + SHA-256
npx tsx scripts/ocr-pages.ts         # OCR the scanned pages
npx tsx scripts/extract-rhp.ts       # Claude extraction (~$0.50, needs ANTHROPIC_API_KEY)
npx tsx scripts/reverify.ts          # re-run the code checks on saved runs, $0
npx tsx scripts/eval-answer-key.ts   # score runs against the answer key, $0
npx tsx scripts/reconcile-ratios.ts  # our ratios vs the RHP's printed ratios, $0
npx tsx scripts/build-demo.ts        # assets for the static public demo
```

</details>

## Repository

```
app/            Next.js app: reviewer screen, API, case rules, workflow, tests
data/raw/       Tonbo Imaging RHP (public SEBI filing)
data/processed/ text per page, extraction runs, ratio reconciliation
data/answer-key hand-checked answers for 32 facts
deck/           pitch deck (HTML source + PDF)
DESIGN.md       end-to-end design: people, journey, screens, tools, engineering
```

## Data and deployment

- The current extraction script uses Claude. A bank-approved local or Copilot deployment remains to be tested.
- Only public RHP pages reach the model. The Investment Policy, limits and approvals stay in code.
- Web data comes from dated, hashed snapshots the bank provides; live fetch is off unless authorised.
- Reviewer names are typed in this prototype; maker, checker and viewer logins come next.

<div align="center"><sub>Built by <a href="https://github.com/Maheswar-Sah00">Maheswar-Sah00</a> for AUreka 2026</sub></div>
