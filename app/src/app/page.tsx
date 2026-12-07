"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CaseState } from "@/lib/case/case";
import type { CalculatedMetricRecord, ComplianceTestRecord } from "@/lib/calc-engine/types";
import { DEMO, fileHref, getCase, getSource, postCase } from "@/lib/client/api";

interface View {
  case: CaseState;
  gate: { canGenerate: boolean; reason: string; openExceptions: number; checks: ComplianceTestRecord[]; chainBrokenAt: number | null };
  metrics: CalculatedMetricRecord[];
  risks: { id: string; check: string; triggered: boolean; text: string; sourceCitation: string }[];
  tools: { claude: boolean; mastra: boolean; exa: boolean; firecrawl: boolean; deepgram: boolean; langfuse: boolean; resend: boolean };
}

type Suggestion = NonNullable<CaseState["exceptions"][number]["suggestion"]>;
type Tab = "needs" | "facts" | "policy" | "risks" | "audit";

const fmt = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : v === null || v === undefined || v === "" ? "—" : String(v));
const STATUS_WORD: Record<string, string> = { verified: "Checked", flagged: "Flagged", unavailable: "Missing", pass: "Pass", fail: "Fail", conditional: "Conditional", manual_review: "Needs input", critical: "Critical", non_critical: "Minor" };
const STEP_SHORT: Record<string, string> = { ingest: "Read RHP", extract: "Extract", gapfill: "Fill gaps", analyse: "Analyse", "maker-review": "Maker", "notify-checker": "Notify", "checker-approval": "Checker", publish: "Publish" };

/* ── The hero: an RHP page that fills with heat as the case is checked ─────────────────────────── */
const RAMP = ["#ffe39a", "#ffc861", "#ffa23d", "#f2622e", "#e2453f", "#d6336c", "#a5285f", "#6e1f4c", "#4a1838"];
function rnd(i: number) { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

function PageMosaic({ progress, done }: { progress: number; done: boolean }) {
  const COLS = 22, ROWS = 26;
  const cells = useMemo(() => Array.from({ length: COLS * ROWS }, (_, i) => i), []);
  const fillRow = ROWS - Math.round(progress * ROWS); // rows below this are lit
  return (
    <div className={`mosaic ${done ? "done" : ""}`} aria-label={`${Math.round(progress * 100)}% of the case checked`}>
      <div className="glow" style={{ opacity: 0.25 + progress * 0.75 }} />
      <div className="sheet">
        <div className="lines" aria-hidden>{Array.from({ length: 7 }, (_, i) => <i key={i} style={{ width: `${55 + rnd(i + 3) * 40}%` }} />)}</div>
        <div className="px" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
          {cells.map((i) => {
            const r = Math.floor(i / COLS);
            const depth = r - fillRow; // >=0 lit
            const edge = depth < 0 && depth > -4 && rnd(i) > 0.55 + (-depth) * 0.12;
            const lit = depth >= 0 || edge;
            // yellow at the bottom of the page, magenta-plum towards the top, with a little noise
            const t = Math.min(RAMP.length - 1, Math.max(0, Math.round(((ROWS - 1 - r) / (ROWS - 1)) * (RAMP.length - 1) * 1.15 + (rnd(i * 7) - 0.5) * 2.2)));
            const color = RAMP[t];
            return <i key={i} style={lit ? { background: color, animationDelay: `${(rnd(i * 3) * 4).toFixed(2)}s` } : undefined} className={lit ? (edge ? "on edge" : "on") : ""} />;
          })}
        </div>
      </div>
    </div>
  );
}

/* ── Dictation (Deepgram) ───────────────────────────────────────────────────────────────────── */
function Mic({ onText, enabled }: { onText: (t: string) => void; enabled: boolean }) {
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [err, setErr] = useState("");
  const start = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState("busy");
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        const res = await fetch("/api/stt", { method: "POST", headers: { "content-type": blob.type }, body: blob });
        const j = await res.json();
        if (res.ok && j.transcript) onText(j.transcript);
        else setErr(j.error ?? "Nothing heard. Try again closer to the mic.");
        setState("idle");
      };
      r.start();
      setRec(r);
      setState("rec");
    } catch {
      setErr("Microphone blocked. Allow it in the browser.");
    }
  };
  return (
    <>
      <button type="button" className={`btn quiet ${state}`} disabled={!enabled || state === "busy"} title={enabled ? "Speak in English or Hindi" : "Add DEEPGRAM_API_KEY to dictate"}
        onClick={() => (state === "rec" ? rec?.stop() : start())}>
        {state === "rec" ? "Stop" : state === "busy" ? "Writing…" : "Dictate"}
      </button>
      {err && <span className="err">{err}</span>}
    </>
  );
}

function Stepper({ steps }: { steps: NonNullable<CaseState["workflow"]>["steps"] }) {
  return (
    <ol className="stepper" aria-label="Case progress">
      {steps.map((s) => (
        <li key={s.id} className={s.status} title={s.note || s.status}>
          <b />
          <span>{STEP_SHORT[s.id] ?? s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function SuggestionBox({ s, onUse }: { s: Suggestion; onUse: (value: string, why: string) => void }) {
  const top = s.candidates[0]!;
  const when = (t: string) => t.slice(0, 10);
  if (s.status === "conflict")
    return (
      <div className="sug conflict">
        <p>Sources disagree. Pick one.</p>
        {s.candidates.map((c) => (
          <button key={c.snapshotId + c.value} className="pick" onClick={() => onUse(String(c.value), `Chose ${c.domain} (${c.sourceKind}, ${when(c.retrievedAt)}): "${c.quote.slice(0, 120)}"`)}>
            <b>{String(c.value)}</b><span>{c.domain}</span>
          </button>
        ))}
      </div>
    );
  return (
    <div className="sug">
      <p><b>{String(top.value)}</b> found in {top.domain}{s.candidates.length > 1 ? `, ${s.candidates.length} sources agree` : ""}</p>
      <q>{top.quote}</q>
      <button className="btn quiet" onClick={() => onUse(String(top.value), `Accepted from ${top.sourceKind} snapshot ${top.snapshotId} (${top.domain}, retrieved ${when(top.retrievedAt)}): "${top.quote.slice(0, 120)}"`)}>Use this value</button>
    </div>
  );
}

const TOOLS: { k: keyof View["tools"]; name: string; job: string }[] = [
  { k: "claude", name: "Claude", job: "Reads the RHP" },
  { k: "mastra", name: "Mastra", job: "Runs the case" },
  { k: "exa", name: "Exa", job: "Finds missing facts" },
  { k: "firecrawl", name: "Firecrawl", job: "Saves dated copies" },
  { k: "deepgram", name: "Deepgram", job: "Dictation" },
  { k: "langfuse", name: "Langfuse", job: "Cost and accuracy" },
  { k: "resend", name: "Resend", job: "Emails the checker" },
];

export default function Page() {
  const [v, setV] = useState<View | null>(null);
  const [reviewer, setReviewer] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);

  useEffect(() => {
    setReviewer(localStorage.getItem("reviewer") ?? "");
    getCase().then(setV);
    const q = new URLSearchParams(window.location.search);
    if (q.get("view")) setViewing(q.get("view"));
    if (q.get("tab")) setTab(q.get("tab") as Tab);
  }, []);

  const post = useCallback(async (body: object, errKey: string) => {
    const r = await postCase(body as Parameters<typeof postCase>[0]);
    if (!r.ok) return setErr((e) => ({ ...e, [errKey]: r.error }));
    setErr((e) => ({ ...e, [errKey]: "" }));
    setV(r.data as View);
  }, []);

  if (!v) return <div className="loading">Opening the case…</div>;
  const s = v.case;
  const g = v.gate;
  const verified = s.fields.filter((f) => f.record.validationStatus === "verified").length;
  const pending = s.exceptions.filter((e) => !e.resolved);
  const done = s.exceptions.filter((e) => e.resolved);
  const settled = g.checks.filter((c) => c.status !== "manual_review").length;
  const flags = v.risks.filter((r) => r.triggered).length;
  const total = s.fields.length + s.exceptions.length + g.checks.length + 1;
  const progress = s.approval ? 1 : (verified + done.length + settled) / total;
  const active: Tab = tab ?? (pending.length ? "needs" : "facts");
  const company = s.issuerName.replace(/ (India )?Limited$/i, "");

  const headline = s.approval
    ? ["Approved by two people.", "Ready for the committee."]
    : pending.length
      ? [`${company} IPO.`, `${pending.length} ${pending.length === 1 ? "thing needs" : "things need"} you.`]
      : ["Every exception cleared.", "Now someone else signs."];

  return (
    <>
      <header className="nav">
        <div className="brand"><Logo /> Gatekeeper</div>
        <div className="case-name">{s.issuerName}</div>
        <div className="spacer" />
        <label className="who">
          <span>You are</span>
          <input placeholder="Your name" value={reviewer} onChange={(e) => { setReviewer(e.target.value); localStorage.setItem("reviewer", e.target.value); }} />
        </label>
        <div className={`gate ${g.canGenerate ? "open" : ""} ${s.approval ? "signed" : ""}`}>
          <i />{s.approval ? "Approved" : g.canGenerate ? "Ready to approve" : `Locked, ${g.openExceptions} open`}
        </div>
      </header>

      <main className="wrap">
        {s.isSample && <div className="banner">Sample data. Run the extraction to load the real RHP.</div>}
        {DEMO && <div className="banner demo">Live demo on the real Tonbo RHP run. Your clicks stay in this browser. Clear an item, then approve under a different name.</div>}

        <section className="hero">
          <div className="hero-text">
            <h1><span className="dim">{headline[0]}</span><span className="bright">{headline[1]}</span></h1>
            <p className="lede">{s.approval ? "Every number traced to its page. Maker and checker both on record." : "Every number is checked against its page in the RHP. You clear what is flagged; someone else signs."}</p>
            <dl className="kpis">
              <div><dt>{verified}<small>/{s.fields.length}</small></dt><dd>facts checked on the page</dd></div>
              <div><dt>{settled}<small>/{g.checks.length}</small></dt><dd>policy checks settled</dd></div>
              <div><dt>{flags}</dt><dd>risks for the committee</dd></div>
              <div><dt className={g.chainBrokenAt === null ? "" : "bad"}>{g.chainBrokenAt === null ? "Intact" : "Broken"}</dt><dd>audit log, {s.audit.length} events</dd></div>
            </dl>
          </div>
          <PageMosaic progress={progress} done={!!s.approval} />
        </section>

        {s.workflow && <Stepper steps={s.workflow.steps} />}

        <section className="layout">
          <div className="panel main">
            <nav className="tabs" role="tablist">
              {([
                ["needs", "Needs you", pending.length],
                ["facts", "Facts", s.fields.length],
                ["policy", "Policy", g.checks.length],
                ["risks", "Risks", flags],
                ["audit", "Audit log", s.audit.length],
              ] as [Tab, string, number][]).map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={active === k} className={active === k ? "on" : ""} onClick={() => setTab(k)}>{label}<em>{n}</em></button>
              ))}
            </nav>

            {active === "needs" && (
              <div className="list">
                {pending.length === 0 && <div className="empty"><b>Nothing left to clear.</b><span>Ask a second person to approve on the right.</span></div>}
                {pending.map((e) => (
                  <ExceptionCard key={e.id} title={s.fields.find((f) => f.key === e.relatedField)?.record.fieldName ?? e.relatedField ?? e.id} desc={e.description} severity={e.severity}
                    suggestion={e.suggestion} dictation={v.tools.deepgram} error={err[e.id]} onResolve={(value, rationale) => post({ action: "resolve", id: e.id, reviewer, value, rationale }, e.id)} />
                ))}
                {done.length > 0 && <h3 className="sub">Cleared</h3>}
                {done.map((e) => (
                  <div key={e.id} className="cleared">
                    <span className="tick" />
                    <div><b>{s.fields.find((f) => f.key === e.relatedField)?.record.fieldName ?? e.relatedField}</b> set to {fmt(e.resolution?.selectedValue)}<small>{e.resolution?.reviewer}: {e.resolution?.rationale}</small></div>
                  </div>
                ))}
              </div>
            )}

            {active === "facts" && (
              <table className="facts">
                <thead><tr><th>Fact</th><th>Value</th><th>Page</th><th /></tr></thead>
                <tbody>
                  {s.fields.map((f) => <FieldRow key={f.key} f={f} open={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)} onShow={setViewing} />)}
                </tbody>
              </table>
            )}

            {active === "policy" && (
              <div className="rows">
                {g.checks.map((c) => (
                  <div className="row" key={c.rule}>
                    <div><b>{c.rule}</b><small>{c.threshold}</small></div>
                    <span className="val">{fmt(c.actualValue)}</span>
                    <span className={`chip ${c.status}`}>{STATUS_WORD[c.status] ?? c.status}</span>
                  </div>
                ))}
                <h3 className="sub">Ratios</h3>
                <div className="ratios">
                  {v.metrics.map((m) => (
                    <div key={m.metric} title={`${m.formula}`}>
                      <dt>{m.result === null ? "—" : `${fmt(m.result)}${m.unit === "%" ? "%" : m.unit === "x" ? "x" : /crore/i.test(m.unit ?? "") ? " cr" : ""}`}</dt>
                      <dd>{m.metric}</dd>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {active === "risks" && (
              <div className="rows">
                {v.risks.map((r) => (
                  <div className="row" key={r.id} title={r.sourceCitation}>
                    <div><b>{r.check}</b><small>{r.text}</small></div>
                    <span className={`chip ${r.triggered ? "conditional" : "pass"}`}>{r.triggered ? "Discuss" : "Fine"}</span>
                  </div>
                ))}
              </div>
            )}

            {active === "audit" && (
              <div className="audit">
                {[...s.audit].reverse().map((a) => (
                  <div key={a.version}>
                    <span className="n">{a.version}</span>
                    <div><b>{a.actor}</b> {a.action.replace(/_/g, " ")}{a.reason ? <small>{a.reason}</small> : null}</div>
                    <code>{a.hash.slice(0, 10)}</code>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="side">
            <Approval canGenerate={g.canGenerate} reason={g.reason} approval={s.approval} dictation={v.tools.deepgram} error={err.approve} open={pending.length}
              onApprove={(rec) => post({ action: "approve", reviewer, recommendation: rec }, "approve")} />

            <div className="panel files">
              <h2>Files</h2>
              <a href={fileHref("working", s)} download><FileIcon kind="xls" /><span>IPO Working<small>Excel</small></span></a>
              <a href={fileHref("note", s)} download><FileIcon kind="doc" /><span>IC Note<small>{s.approval ? "Word, approved" : "Word, draft"}</small></span></a>
              <a href={fileHref("audit", s)} download="audit-log.json"><FileIcon kind="log" /><span>Audit log<small>JSON</small></span></a>
            </div>

            <div className="panel tools">
              <h2>Running on</h2>
              <div className="tiles">
                {TOOLS.map((t) => (
                  <div key={t.k} className={`tile ${v.tools[t.k] ? "on" : ""}`} title={v.tools[t.k] ? "Connected" : "No key yet, step skipped"}>
                    <b>{t.name}</b><small>{t.job}</small>
                  </div>
                ))}
              </div>
              {s.gapfill && s.gapfill.snapshots.length > 0 && (
                <div className="snaps">
                  {s.gapfill.snapshots.map((sn) => <div key={sn.id}>{sn.domain}<code>{sn.retrievedAt.slice(0, 10)}</code></div>)}
                </div>
              )}
            </div>
            <button className="reset" onClick={() => confirm("Start the case again from the fresh extraction?") && post({ action: "reset" }, "reset")}>Start the case again</button>
          </aside>
        </section>
      </main>
      {viewing && <SourceViewer k={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function Logo() {
  // a 3×3 pixel gate: top bar + two posts, heat from yellow (top) to magenta (bottom)
  const colors = [RAMP[0], RAMP[1], RAMP[2], RAMP[3], null, RAMP[3], RAMP[5], null, RAMP[5]];
  return <span className="logo" aria-hidden>{colors.map((c, i) => <i key={i} style={c ? { background: c } : undefined} />)}</span>;
}

function FileIcon({ kind }: { kind: "xls" | "doc" | "log" }) {
  return <span className={`ficon ${kind}`} aria-hidden>{kind === "xls" ? "XLS" : kind === "doc" ? "DOC" : "LOG"}</span>;
}

interface SourceView { field: string; page: number; quote: string | null; matched: string; boxes: { x: number; y: number; w: number; h: number }[]; image: string }

function SourceViewer({ k, onClose }: { k: string; onClose: () => void }) {
  const [v, setV] = useState<SourceView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    getSource(k).then((r) => (r.ok ? setV(r.data) : setErr(r.error)));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [k, onClose]);
  useEffect(() => {
    if (v) document.getElementById("hl-0")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [v]);
  const note: Record<string, string> = { quote: "Sentence found on this page", partial: "Sentence partly found", value: "Value found on this page", none: "Sentence not on this page" };
  return (
    <div className="viewer-bg" onClick={onClose}>
      <div className="viewer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Source page">
        <div className="viewer-head">
          <div>
            <b>{v?.field ?? "Opening page…"}</b>
            {v && <span className={`chip ${v.matched === "none" ? "fail" : "pass"}`}>{note[v.matched]}</span>}
          </div>
          {v && <code>RHP p.{v.page}</code>}
          <button className="btn quiet" onClick={onClose}>Close</button>
        </div>
        {err && <div className="err pad">{err}</div>}
        {v && (
          <div className="viewer-body">
            <div className="pagewrap">
              <img src={v.image} alt={`RHP page ${v.page}`} />
              {v.boxes.map((b, i) => <i key={i} id={`hl-${i}`} className="hl" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FieldRow({ f, open, onClick, onShow }: { f: CaseState["fields"][number]; open: boolean; onClick: () => void; onShow: (k: string) => void }) {
  const r = f.record;
  const page = /^p\.(\d+)/.exec(r.pageOrSection ?? "")?.[1];
  return (
    <>
      <tr className={`fr ${open ? "open" : ""}`} onClick={onClick}>
        <td>{r.fieldName}</td>
        <td className="v">{fmt(r.value)}<small>{r.value !== null ? r.unit ?? "" : ""}</small></td>
        <td className="p">{page ? `p.${page}` : /review|accepted|snapshot/i.test(r.pageOrSection ?? "") ? <span className="by">Reviewer</span> : "—"}</td>
        <td><span className={`chip ${r.validationStatus}`}>{STATUS_WORD[r.validationStatus] ?? r.validationStatus}</span></td>
      </tr>
      {open && (
        <tr className="detail"><td colSpan={4}>
          <q>{f.quote ?? "Not stated in the document."}</q>
          {page && <button className="btn" onClick={(e) => { e.stopPropagation(); onShow(f.key); }}>Show on page {page}</button>}
        </td></tr>
      )}
    </>
  );
}

/** Turn the engine's exception text into one plain sentence. */
function plain(desc: string): string {
  const notIn = /not found in /i.test(desc);
  const m = /value "([^"]+)" does not appear in the cited text on (p\.\d+)/i.exec(desc);
  if (m) { const said = m[1] ?? ""; return `Claude read “${said.length > 40 ? said.slice(0, 40) + "…" : said}”, but those words aren’t on ${m[2] ?? "the page"}. Confirm it.`; }
  if (notIn) return "Not in the RHP. Add it from the next source, or mark it not applicable.";
  if (/disagree|conflict/i.test(desc)) return "Two sources give different values. Pick one.";
  return desc;
}

function ExceptionCard(p: { title: string; desc: string; severity: string; suggestion?: Suggestion; dictation: boolean; error?: string; onResolve: (v: string, r: string) => void }) {
  const [value, setValue] = useState("");
  const [why, setWhy] = useState("");
  return (
    <div className={`exc ${p.severity}`}>
      <div className="exc-head"><b>{p.title}</b><span className={`chip ${p.severity}`}>{STATUS_WORD[p.severity] ?? p.severity}</span></div>
      <p title={p.desc}>{plain(p.desc)}</p>
      {p.suggestion && <SuggestionBox s={p.suggestion} onUse={(v, w) => { setValue(v); setWhy(w); }} />}
      <div className="form">
        <input aria-label="Value" placeholder={p.severity === "critical" ? "Correct value" : "Value (optional)"} value={value} onChange={(e) => setValue(e.target.value)} />
        <input aria-label="Reason" className="grow" placeholder="Why, and where you found it" value={why} onChange={(e) => setWhy(e.target.value)} />
        <Mic enabled={p.dictation} onText={(t) => setWhy((w) => (w ? `${w} ${t}` : t))} />
        <button className="btn" onClick={() => p.onResolve(value, why)}>Clear</button>
      </div>
      {p.error && <div className="err">{p.error}</div>}
    </div>
  );
}

function Approval(p: { canGenerate: boolean; reason: string; approval: CaseState["approval"]; dictation: boolean; error?: string; open: number; onApprove: (rec: string) => void }) {
  const [rec, setRec] = useState("");
  return (
    <div className={`panel approve ${p.approval ? "signed" : p.canGenerate ? "ready" : ""}`}>
      <h2>Recommendation</h2>
      {p.approval ? (
        <div className="signed-box">
          <q>{p.approval.recommendation}</q>
          <div className="signer"><span className="seal" /><small>Signed by {p.approval.reviewer}</small></div>
        </div>
      ) : (
        <>
          <p className="state">{p.canGenerate ? "Unlocked. Written and signed by the checker, never the AI." : `Locked until ${p.open} ${p.open === 1 ? "exception is" : "exceptions are"} cleared.`}</p>
          <textarea disabled={!p.canGenerate} placeholder="Your recommendation to the committee" value={rec} onChange={(e) => setRec(e.target.value)} />
          <div className="form">
            <button className="btn" disabled={!p.canGenerate} onClick={() => p.onApprove(rec)}>Approve</button>
            <Mic enabled={p.canGenerate && p.dictation} onText={(t) => setRec((r) => (r ? `${r} ${t}` : t))} />
          </div>
          <p className="hint">The person who cleared the exceptions can’t approve.</p>
          {p.error && <div className="err">{p.error}</div>}
        </>
      )}
    </div>
  );
}
