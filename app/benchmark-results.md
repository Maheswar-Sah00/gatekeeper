# IPO extraction benchmark

From app, run `node_modules/.bin/vite-node scripts/benchmark-rhp.ts -- PATH_TO_SAVED_PAGES --write`. Omit the folder to test only the two local RHP PDFs. Saved inputs must end in .pdf.pages.json. If an adjacent PDF exists its hash must agree with the recorded hash.

Generic first-pass extraction only. No issuer hints, notices, manual edits or model calls. Verified means accepted by the parser. Counts measure field coverage, not accuracy. Optional statement rows vary by issuer. Missing rows outside the generated schema are not counted. These are development examples, not a blind holdout.

| Source | Input | SHA-256 prefix | Pages | Fields | Verified | Flagged | Unavailable | Open exceptions |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Milestone_RHP.pdf | PDF | ba640db1dd8a | 543 | 99 | 57 | 12 | 30 | 30 |
| Tonbo_RHP.pdf | PDF | 85e1fde8bb46 | 554 | 90 | 6 | 56 | 28 | 28 |
| jsw.pdf | saved pages | e4499fb65fdc | 774 | 100 | 29 | 48 | 23 | 23 |
| lens.pdf | saved pages | 757db636fdcd | 1083 | 100 | 67 | 9 | 24 | 24 |
| meesho.pdf | saved pages | 82a545ea4298 | 689 | 94 | 69 | 3 | 22 | 22 |
| wake.pdf | saved pages | c0631c0a92b1 | 482 | 100 | 79 | 0 | 21 | 21 |

## Tonbo label check

Only Tonbo has a builder-labelled answer key. Exact values ignore case and whitespace. This check does not score semantic equivalents or unverified suggestions. Citation agreement requires at least one labelled page.

- Verified value agreement among accepted labelled fields: 4/4.
- Correct verified values with matching pages across all findable labels: 2/28.
- Incorrectly verified absent fields: 0/4.
- Accepted values differing from key: none.
- Matching values without a labelled page: revenue_fy_latest_mn, revenue_fy_prior_mn.
