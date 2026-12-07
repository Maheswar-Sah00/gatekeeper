<div align="center">

<img src="docs/banner.png" alt="Gatekeeper" width="100%">

# Gatekeeper

**Every number in an IPO note, traced to its page. Two people sign before it reaches the committee.**

[![Live demo](https://img.shields.io/badge/Live_demo-open-f2622e?style=for-the-badge)](https://maheswar-sah00.github.io/gatekeeper/)
[![Deck](https://img.shields.io/badge/Deck-PDF-ffb347?style=for-the-badge)](https://maheswar-sah00.github.io/gatekeeper/deck/Gatekeeper_AUreka.pdf)
[![Tests](https://img.shields.io/badge/tests-52_passing-9ad99a?style=for-the-badge)](#run-it-locally)

AUreka 2026 · Theme 2: AI-powered IPO Note and Investment Working automation · built on the real Tonbo Imaging RHP (554 pages, SEBI)

</div>

---

## Judges: start here

| In 30 seconds | In 5 minutes |
|---|---|
| Open the **[live demo](https://maheswar-sah00.github.io/gatekeeper/)**. No sign-up. It is the real extraction of Tonbo Imaging’s RHP. | Open **Facts**, click any row, then **Show on page**: the RHP page opens with the sentence highlighted. |
| The page in the hero fills as the case gets checked. | In **Needs you**, type a name at the top and clear an item. Try to approve under the same name: it is refused. Approve under another name: it goes through. |
| | Download the **IPO Working** (Excel) and **IC Note** (Word). The audit log downloads with its hash chain. |

> The public demo runs the same case rules in your browser on a saved run. Calls to Claude and the other tools happen only in the full app (`npm run dev`, with keys).

## The problem

A DCM analyst has about four days between the RHP landing and the anchor book. In that time they pull roughly thirty facts out of a 554-page document, run the Investment Policy, and write the IC note, and every number has to be traced to its page by hand. The same work repeats for every IPO.

## What Gatekeeper does

```
Claude reads  →  code checks the page  →  a maker clears the flags  →  a different checker signs
```

- **Every fact carries its page and the exact sentence.** Code, not the model, confirms the sentence is on that page and contains the value. Wrong pages are corrected; doubtful facts go to a person.
- **The Investment Policy is code.** Seven mandatory checks, exposure limits and ratios, with formulas shown. A missing input gives “needs input”, never a pass.
- **Maker–checker is enforced on the server.** Whoever cleared the exceptions cannot approve.
- **A tamper-evident log.** Each entry hashes the one before it, so a quiet edit breaks the chain.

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

| Measure | Result |
|---|---|
| Wrong page references reaching the note, 3 runs, 90 answers | **Claude alone: 9 · with Gatekeeper: 0** |
| Fact accuracy, latest run, 32-fact hand-checked answer key | **32 / 32** |
| Issue size at the ₹700 cap | **₹852.18 cr**, matches the announcement |
| Ratios against the RHP’s own printed figures | EBITDA margin, growth, PAT margin, issue size match; ROE and D/E differ by definition, flagged |
| Cost and time per RHP | **~40 s, $0.51** (48 pages read) |
| Risk a skim misses | Largest customer **57%** of revenue in FY25, **55%** in Q1 FY27, vs 14% in FY26 (p.29) |

<details>
<summary><b>How the numbers were measured</b></summary>

- `app/scripts/eval-answer-key.ts` scores each saved run against `data/answer-key/Tonbo_RHP.answer-key.json`.
- `app/scripts/reconcile-ratios.ts` recomputes ratios from extracted inputs and compares them with the ratios printed in the RHP.
- The answer key was built from the RHP text by one person; a second check is planned for the prototype phase.

</details>

## Run it locally

```powershell
cd app
npm install
npm test                         # 52 tests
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

- In production the model runs as Claude on Amazon Bedrock inside the bank’s own AWS account.
- Only public RHP pages reach the model. The Investment Policy, limits and approvals stay in code.
- Web data comes from dated, hashed snapshots the bank provides; live fetch is off unless authorised.
- Reviewer names are typed in this prototype; maker, checker and viewer logins come next.

<div align="center"><sub>Built by <a href="https://github.com/Maheswar-Sah00">Maheswar-Sah00</a> for AUreka 2026</sub></div>
