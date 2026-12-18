<div align="center">

# Gatekeeper

**Can an investment committee trace a number in its IPO note back to the page that supports it?**

Gatekeeper gives AU Bank’s treasury team a single place to check a prospectus, size a bid, test investment policy and prepare a committee pack.

[![Open Gatekeeper](https://img.shields.io/badge/Open_Gatekeeper-FF765D?style=for-the-badge&logo=railway&logoColor=111111)](https://gatekeeper-production-151b4d1e.up.railway.app/inbox)
[![Guided review](https://img.shields.io/badge/5_step_walkthrough-191919?style=for-the-badge)](https://gatekeeper-production-151b4d1e.up.railway.app/?issuer=milestone&tab=needs&tour=1#review)
[![Pitch deck](https://img.shields.io/badge/Pitch_deck-FFE0A6?style=for-the-badge)](deck/Gatekeeper_AUreka.pdf)

[AUreka 2026](https://www.hackerearth.com/community/challenges/hackathon/aureka-hackathon-by-au-bank/) · **AU Small Finance Bank** · Theme 2 · AI-Powered IPO Note and Investment Working Automation

[Judge walkthrough](#judge-walkthrough) · [System design](#system-design) · [Evidence](#evidence) · [Evaluation](#aureka-evaluation) · [Quick start](#quick-start)

</div>

[![Gatekeeper deal inbox with the upload and guided review options](docs/inbox-live.png)](https://gatekeeper-production-151b4d1e.up.railway.app/inbox)

## Judge walkthrough

**Open the [Milestone Gears guide](https://gatekeeper-production-151b4d1e.up.railway.app/?issuer=milestone&tab=needs&tour=1#review).** It opens a prepared case in a browser-specific workspace. No sign-in or file upload is required. The numbered guide takes you through the same screens an analyst uses.

| Step | Where to click | What to look for |
| :--- | :--- | :--- |
| **01** | **Needs you** → **Critical** | The prospectus leaves the final share count open. Inspect the page reference. Leave the count open until a filing supplies it. |
| **02** | **Filings** → **Price band** | Match the issuer, date and original notice. Check the ₹211 floor, ₹222 cap and 67-share lot. Accept the notice into the draft after checking it. |
| **03** | **Bid sizing** → **Budget** | Enter ₹7 crore as `70000000`. Compare the two prices, inspect the binding ceiling and save the comparison. |
| **04** | **Policy** | Open a pending check. Compare the rule, its source clause, the measured exposure and the information needed to decide it. |
| **05** | **Risks** → **Preview IC note** → **Download ZIP** | Read the draft recommendation and open the four documents. Match the revision suffix across their filenames. |

**For the AUreka reference case**, open [Tonbo Imaging](https://gatekeeper-production-151b4d1e.up.railway.app/?tab=needs&tour=1#review). Use **Facts** to inspect a citation and **Audit log** to follow an edit. The [original 554-page RHP](data/raw/Tonbo_RHP.pdf) is in the repository.

### Try a fresh upload with Groq

1. Download the [Veyora training packet](https://github.com/Maheswar-Sah00/gatekeeper/raw/refs/heads/main/docs/Veyora-training.zip) and unzip it.
2. Open the [deal inbox](https://gatekeeper-production-151b4d1e.up.railway.app/inbox#start). Select all five files together. The fictional case contains an RHP, price notice, anchor letter, policy extract and budget with exposure balances.
3. Select **Ask Groq** to run the assisted path, then **Upload RHP**. Watch the intake status and check the suggestion count in **Needs you**.
4. In **Bid sizing**, verify a 75-share lot costs ₹13,500 at ₹180 and ₹14,400 at ₹192. Change the budget and save it.
5. Download the pack. Find the revised amount in Excel and the Word note. Look for the corresponding change in the audit JSON.

Use public or fictional documents in the judge workspace. The Veyora data and policy are illustrative.

## Why Gatekeeper

An IPO changes while the analyst is preparing the working. A prospectus may leave the price blank. A later advertisement supplies it. Anchor allocations arrive separately. A revised price changes the cash requirement, which can change the exposure decision. The spreadsheet and committee note then need the same correction.

Gatekeeper keeps the evidence, reviewer decisions and calculations together in a versioned case. A change to accepted terms retires the earlier bid comparison. The analyst can see what needs review before regenerating the pack.

![Milestone Gears review showing the five steps, open evidence requests, approval state and downloadable files](docs/review-live.png)

## How the review works

### A decision you can reproduce

Milestone Gears illustrates why the lot size matters. Take a ₹7 crore budget and hold the budget constant. The [price notice](data/raw/Milestone_price.pdf) specifies the lot size and the two prices.

| Calculation | Floor | Cap |
| :--- | ---: | ---: |
| Price per share | ₹211 | ₹222 |
| Cost of 67 shares | ₹14,137 | ₹14,874 |
| Whole lots within budget | 4,951 | 4,706 |
| Shares | 3,31,717 | 3,15,302 |
| Cash required | ₹6,99,92,287 | ₹6,99,97,044 |
| Unused budget | ₹7,713 | ₹2,956 |

At the cap, the same budget buys **245 fewer lots**. Gatekeeper also checks the proposed cash against remaining issuer, annual, aggregate and group headroom. The [scenario engine](app/src/lib/case/scenario.ts) works in paise and rounds down to whole lots. The reviewer sees both the budget result and the binding policy ceiling.

### What moves a case forward

```mermaid
flowchart TD
    A[Upload RHP and supporting files] --> B[Identify issuer and index PDF pages]
    B --> C[Collect cited readings]
    C --> D{Enough matching evidence?}
    D -->|Yes| E[Record verified fact]
    D -->|Missing or conflicting| F[Show source and request review]
    F -->|Correction with reason| E
    F -->|Awaiting filing| G[Keep exception in draft]
    E --> H[Compare bids and test policy]
    G --> H
    H --> I[Generate revision-specific draft pack]
    I --> J{Checks clear and audit intact?}
    J -->|Review needed| F
    J -->|Eligible case| K[Independent checker reviews recommendation]
    K --> L[Record approval and revision]
```

The maker prepares the case. A separate checker reviews eligible approvals. The committee retains the investment decision. Judges can inspect and regenerate drafts without signing a decision.

## System design

![System architecture showing the browser, local extraction, optional Groq call, evidence checks, calculations, review and versioned exports](docs/system-design.svg)

| Component | Responsibility | Implementation |
| :--- | :--- | :--- |
| Deal inbox | Accept a document packet, show progress and reopen a saved review | [Next.js inbox](app/src/app/inbox/page.tsx) · [Import queue](app/src/app/api/imports/route.ts) |
| Document intake | Identify files by SHA-256, read PDF text, recover scanned policy text and match notices | [Packet parsing](app/src/lib/ingestion/packet.ts) · [OCR](app/src/lib/ingestion/scan.ts) · [Discovery](app/src/lib/ingestion/discovery.ts) |
| Extraction | Align financial periods, compare statement readings and locate missing values | [RHP reader](app/src/lib/ingestion/general.ts) · [Financial history](app/src/lib/ingestion/statements.ts) |
| Assisted reading | Select relevant public excerpts and request structured, quoted suggestions from Groq | [Groq client](app/src/lib/ingestion/groq.ts) · [Citation verification](app/src/lib/extraction/verify-citation.ts) |
| Financial analysis | Evaluate reported figures, ratios, sensitivities and dated peer comparisons | [Metrics](app/src/lib/calc-engine/financial-metrics.ts) · [Reconciliation](app/src/lib/case/reconcile.ts) · [Market evidence](app/src/lib/case/market-analysis.ts) |
| Policy review | Parse clauses, apply exposure balances and show the reason for each result | [Policy extraction](app/src/lib/ingestion/investment-policy.ts) · [Rules](app/src/lib/calc-engine/policy-rules.ts) · [Exposure](app/src/lib/case/exposure.ts) |
| Review history | Isolate guest workspaces, check roles, archive revisions and chain audit events | [Workspace scope](app/src/lib/review-scope.ts) · [Access](app/src/lib/access.ts) · [Store](app/src/lib/case/store.ts) · [Audit chain](app/src/lib/audit/audit-chain.ts) |
| Document generation | Render the approved revision or a labelled draft, validate formulas and bundle the results | [Pack generator](app/src/lib/templates/pack.ts) · [Independent calculation](app/src/lib/templates/independent.ts) |

### How an AI reading becomes a review item

Gatekeeper searches the entire RHP locally for fields that still need a value. A page locator alone keeps a field eligible for extraction. For an assisted upload, the server selects up to ten relevant excerpts and sends them with the requested fields to Groq’s `openai/gpt-oss-20b` model. The policy, exposure file and reviewer credentials stay outside that request.

A proposed value must appear in the quoted passage on the cited PDF page. Additional checks distinguish the issue component, reporting period and ownership scope. For example, Tonbo’s cover gives **12,174,046 shares** under offer for sale. A quote containing just the number cannot substantiate a fresh issue. This distinction is covered by a [regression test](app/src/lib/ingestion/groq.test.ts).

The reviewer can inspect a proposal before accepting it. Gatekeeper records the reason and source of a correction. The calculation engine computes the financial results and the policy engine determines each check’s status.

### How a revision stays consistent

```mermaid
sequenceDiagram
    actor Analyst
    participant UI as Review screen
    participant API as Case API
    participant Store as Revision store
    participant Export as Export service
    Analyst->>UI: Correct a value and cite the source
    UI->>API: Submit change with current revision
    API->>Store: Compare with latest audit hash
    alt Revision changed
        API-->>UI: Request refresh before saving
    else Current revision
        API->>Store: Archive prior state and append event
        API-->>UI: Updated case and policy results
        UI->>Export: Request ZIP for this revision
        Export->>Store: Read matching snapshot
        Export->>Export: Render documents and verify formulas
        Export-->>Analyst: Four files with one revision suffix
    end
```

## Inside the committee pack

| File | Who uses it | What to inspect |
| :--- | :--- | :--- |
| **IPO Working** · XLSX | Treasury analyst | Cited inputs, linked formulas, financial history, bid sizing and exposure |
| **IC Note** · DOCX | Investment committee | Offer terms, financial trends, material risks, policy findings and reviewer recommendation |
| **Exceptions** · CSV | Maker and checker | Unresolved fields, policy questions, calculation inputs and reconciliation differences |
| **Audit** · JSON | Independent reviewer | Revision hash, event history, supporting evidence, policy checks and chain integrity |

The Excel exporter checks generated formulas in code. On Railway, LibreOffice recalculates a disposable copy and compares the results with the stored values. A mismatch pauses the workbook export for review.

## Evidence

| Check | Observed result | Reproduce |
| :--- | :--- | :--- |
| Automated suite | **156 tests** passed across **33 test files** | Run `npm test` in `app/` |
| Multi-issuer extraction | **6 RHPs** covering **4,125 pages** | [Benchmark method and results](app/benchmark-results.md) |
| Hosted Veyora exercise | **76 formulas** matched independent recalculation | Import the five training files and download the ZIP |
| Export consistency | **4 files** shared a revision identifier | Match filenames against `revision` in the audit JSON |
| Guest separation | A second browser session received an empty inbox and a 404 for the first session’s upload | Open the same case URL in a separate browser profile |

For a field-by-field review, compare the [Tonbo answer key](data/answer-key/Tonbo_RHP.answer-key.json), [saved extraction](data/processed/Tonbo_RHP.extraction.json) and [ratio reconciliation](data/processed/ratio-reconciliation.json). The benchmark reports generic first-pass coverage separately from the prepared cases.

## AUreka evaluation

The following weights come from the Theme 2 brief. Each row points to something a judge can inspect.

| Evaluation area | Weight | Suggested check |
| :--- | ---: | :--- |
| Extraction accuracy | 20% | Compare a field’s value, period and unit with the source and Tonbo answer key. |
| Numerical accuracy | 20% | Reproduce the whole-lot calculation above, then inspect the workbook recalculation result. |
| Source traceability | 15% | Open **Facts**, follow a citation to the PDF and compare it with the quoted text. |
| Policy compliance | 15% | Open **Policy**, inspect a threshold and check how the exposure snapshot affects headroom. |
| Output completeness | 10% | Preview the note, download the pack and match the four outputs to the same revision. |
| Productivity | 10% | Time the Veyora upload through first draft and compare it with preparing the same packet manually. |
| Usability and auditability | 10% | Correct a field with a reason, regenerate the pack and inspect the revision in **Audit log**. |

## Quick start

Use Node.js 22 and npm. Clone the full repository so the app can find the public source documents and prepared cases.

```bash
git clone https://github.com/Maheswar-Sah00/gatekeeper.git
cd gatekeeper/app
npm ci
npm run dev -- -H 127.0.0.1 -p 3140
```

Open [the local inbox](http://127.0.0.1:3140/inbox). For optional assisted extraction, put `GROQ_API_KEY` in `app/.env.local` and restart the server.

<details>
<summary><strong>Tests, production build and deployment</strong></summary>

Run these commands from `app/`.

```bash
npm test
npm run build
npm run start -- -H 127.0.0.1 -p 3140
```

The [Railway service](https://gatekeeper-production-151b4d1e.up.railway.app/inbox) runs the Next.js application, the document queue and LibreOffice in one container with a persistent `/reviews` volume. See the [deployment runbook](app/RUNBOOK.md), [Dockerfile](app/Dockerfile) and [Railway configuration](railway.json).

</details>

<details>
<summary><strong>Repository map</strong></summary>

| Directory | Contents |
| :--- | :--- |
| [app/src/app](app/src/app) | Review screens, deal inbox and server routes |
| [app/src/lib](app/src/lib) | Evidence, calculations, policy, case state, audit and output code |
| [app/scripts](app/scripts) | Extraction, benchmarking, verification and setup tools |
| [data/raw](data/raw) | Public prospectuses and supporting notices |
| [data/processed](data/processed) | Saved cases, source pages and reconciliation records |
| [docs](docs) | Training packet, application screenshots and system diagram |
| [deck](deck) | Pitch presentation and source |

</details>

---

<div align="center">

**Gatekeeper** · Built by [Maheswar Sahoo](https://github.com/Maheswar-Sah00) for AUreka 2026

[Open the inbox](https://gatekeeper-production-151b4d1e.up.railway.app/inbox) · [Try Milestone Gears](https://gatekeeper-production-151b4d1e.up.railway.app/?issuer=milestone&tab=needs&tour=1#review) · [View the pitch deck](deck/Gatekeeper_AUreka.pdf)

</div>
