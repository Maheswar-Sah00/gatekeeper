# Gatekeeper review server

Use a single long-running Node process with persistent local storage. The GitHub Pages build is a static replay. Vercel alone cannot run the disk-backed queue or preserve uploads across instances.

## Local review

From app, run npm run build and npm run start -- -H 127.0.0.1 -p 3140. Visit /inbox. Without GATEKEEPER_ACCOUNTS this is an unauthenticated demonstration. Keep it on loopback with public or simulated data.

## Optional private container

From the repository root in PowerShell with Docker running

```powershell
node app/scripts/review-accounts.mjs
docker build -f app/Dockerfile -t gatekeeper-review .
docker run -e GATEKEEPER_ORIGIN=http://127.0.0.1:3140 --env-file "$HOME/.gatekeeper/server.env" -v gatekeeper-reviews:/reviews -p 127.0.0.1:3140:3000 gatekeeper-review
```

The generator creates sample role accounts once. Protect the directory using account-specific OS permissions. Never commit the credentials. For individual accounts, set GATEKEEPER_ACCOUNTS to a JSON array containing unique name, role and sha256 properties. The digest is SHA-256 of a cryptographically random 32-byte base64url password. Give each person a separate identity. Use a private browser profile per identity. Browser Basic authentication caches the user until the session closes.

Makers prepare drafts. Checkers can approve only cases that pass the existing gate. Viewers can read and download. Real reviews remain drafts. The server enforces role permissions on the API, even where controls remain visible. For a reverse proxy, require HTTPS, restrict access, set GATEKEEPER_ORIGIN to the exact external origin and enforce upload size and request rate limits. Set up backups, retention and encryption separately. No tenant isolation or enterprise identity provider is included.

## Processing and evidence

The inbox queues work on disk. Return in the same browser profile to reconnect after a refresh or server restart. A stopped process retries from the original input. Temporary request bodies are removed on normal completion. Abandoned jobs older than 24 hours are cleaned on subsequent intake. Saved review PDFs and histories persist until managed by the operator. Re-extract creates a new RHP-only draft. An identical upload normally reopens the original review.

Set GROQ_API_KEY on the server to enable the optional Groq checkbox. GATEKEEPER_ASSISTED=0 disables external extraction. Leave the checkbox off for private documents. Gatekeeper searches the entire RHP locally for fields without a value or conflicting readings. Groq receives up to 10 selected excerpts of 1,500 characters each and the missing field names. The server requests strict JSON from openai/gpt-oss-20b. Only quoted suggestions enter review. They never clear exceptions automatically. A provider failure leaves a local draft and allows another assisted upload. Groq calls use your provider quota and are outside the Claude spend ledger. Without Groq, GATEKEEPER_ASSISTED=1 and ANTHROPIC_API_KEY enable the legacy Claude option. The public notice lookup uses Axis Capital and bundled sources.

Use GATEKEEPER_SOFFICE for a custom LibreOffice executable. When detected, the server checks generated formulas with Calc and withholds the workbook on a mismatch or engine failure. Without it only built-in checks run. Print / PDF in the note preview renders the note text, not Word pagination.

Run npm test for the suite. See benchmark-results.md for first-pass coverage and the reproducible benchmark command.

## Railway

1. Create a project from this GitHub repository on main. Leave Root Directory at the repository root. The root railway.json selects app/Dockerfile, the inbox health check and the Railway-provided port.
2. Attach one volume at /reviews. Run one replica. The container fixes the volume ownership before starting as an unprivileged user.
3. Generate credentials locally as described above. Copy the GATEKEEPER_ACCOUNTS entry from server.env into Railway Variables using the raw editor. Never upload accounts.json. Add a fresh GROQ_API_KEY separately. Keep secrets out of build arguments.
4. Under Settings, Networking, generate a public domain. Set GATEKEEPER_ORIGIN to the exact HTTPS origin including the scheme and no trailing slash. Apply staged changes. Check the build and deployment logs.
5. For the public AUreka walkthrough, set GATEKEEPER_JUDGES=1. Open / in a fresh profile and verify the redirect to /inbox. Check that the demo reviewer appears without a password prompt. To require accounts throughout, turn off the flag and redeploy.

## Judge sessions

The hosted demo issues a random HTTP-only session cookie with a 24-hour browser lifetime. Each guest gets a separate workspace under /reviews/judges. Use public or fictional data. Older workspace folders are cleaned during later imports. Credentials, private cases and cross-browser access are checked separately. Guests can prepare drafts and review the supplied examples. Approval requires an eligible case and a separate authenticated checker. Guest dictation is disabled. The service caps guest import requests at eight per session and forty overall in a rolling hour.

To reproduce the demo, unzip docs/Veyora-training.zip, select its five files in one upload, enable Groq and wait for Needs you. Check the price notice, saved bid and policy, then preview the note and download the ZIP. Compare the 12-character revision suffix across the four files. Open the case URL in an unrelated private profile and verify it cannot read the uploaded case.
