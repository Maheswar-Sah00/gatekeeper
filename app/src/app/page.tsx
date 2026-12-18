"use client";
import NotePreview from "./NotePreview";
import ThemeToggle from "./ThemeToggle";
import { useCallback, useEffect, useState } from "react";
import type { CaseState } from "@/lib/case/case";
import type { CalculatedMetricRecord, ComplianceTestRecord } from "@/lib/calc-engine/types";
import {reconcile,noteFor} from "@/lib/case/reconcile";
import {ExposurePanel} from "./exposure";
import {EvidenceDesk} from "./evidence";
import {Working, MarketPanel} from "./working";
import type {Kind} from "@/lib/templates/pack";
import { caseUrl, DEMO, getCase, getSource, postCase } from "@/lib/client/api";

interface View {
  case: CaseState;
  gate: { canGenerate: boolean; reason: string; openExceptions: number; checks: ComplianceTestRecord[]; chainBrokenAt: number | null };
  metrics: CalculatedMetricRecord[];
  risks: { id: string; check: string; triggered: boolean; text: string; sourceCitation: string }[];
  tools: { claude: boolean; mastra: boolean; exa: boolean; firecrawl: boolean; deepgram: boolean; langfuse: boolean; resend: boolean };
}

type Suggestion = NonNullable<CaseState["exceptions"][number]["suggestion"]>;
type Tab = "evidence" | "working" | "market" | "needs" | "facts" | "policy" | "risks" | "audit";

const fmt = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : v === null || v === undefined || v === "" ? "—" : String(v));
const STATUS_WORD: Record<string, string> = { verified: "Checked", flagged: "Flagged", unavailable: "Missing", pass: "Pass", fail: "Fail", conditional: "Conditional", manual_review: "Needs input", critical: "Critical", non_critical: "Minor" };
const STEP_SHORT: Record<string, string> = { ingest: "Read RHP", extract: "Extract", gapfill: "Fill gaps", analyse: "Analyse", "maker-review": "Maker", "notify-checker": "Notify", "checker-approval": "Checker", publish: "Publish" };

/* ── The hero: an RHP page that fills with heat as the case is checked ─────────────────────────── */
function FieldMap({fields}:{fields:CaseState["fields"]}){
 const count=(status:string)=>fields.filter(f=>f.record.validationStatus===status).length;
 return <figure className="fieldMap">
 <figcaption>Evidence coverage <span>{fields.length} fields</span></figcaption>
 <div className="mapGrid" style={{gridTemplateColumns:"repeat("+Math.ceil(fields.length/5)+",1fr)"}}>
 {fields.map(({key,record},index)=><i key={key} className={record.validationStatus} title={record.fieldName+" · "+STATUS_WORD[record.validationStatus]} style={{animationDelay:index*7+"ms"}}/>)}
 </div><div className="keyRow">{["verified","flagged","unavailable"].map(k=><span key={k}><i className={k}/>{count(k)} {STATUS_WORD[k]}</span>)}</div>
 </figure>;
}

function Trends({fields}:{fields:CaseState["fields"]}){
 const groups=[["Revenue","revenue_fy_"],["Net profit","pat_fy_"],["Total assets","statement_assets_fy"]].map(([label,prefix])=>{
  const rows=fields.filter(f=>f.key.startsWith(prefix!)&&typeof f.record.value==="number"&&f.record.validationStatus==="verified"&&/^FY ?20/.test(f.record.period??"")).sort((a,b)=>String(a.record.period).localeCompare(String(b.record.period)));
  return {label,rows};
 }).filter(g=>g.rows.length>1);
 if(!groups.length)return null;
 return <div className="trends">{groups.map(({label,rows})=>{
 const max=Math.max(...rows.map(f=>Math.abs(Number(f.record.value))),1);
 return <section key={label}><b>{label}</b><small>₹ million</small>
 {rows.map(f=><div key={f.key}><span>{f.record.period}</span><div><i style={{width:Math.abs(Number(f.record.value))*100/max+"%",background:Number(f.record.value)<0?"#ff7571":"var(--chart-positive,#74d6ff)"}}/></div><span>{fmt(f.record.value)}</span></div>)}</section>;
 })}</div>
}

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
  const [account,setAccount]=useState<{name:string;role:string}|null>(null);
  const [queueFilter,selectQueue]=useState("All");
  const [reviewer, setReviewer] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const [parity,setParity]=useState("");
  const [exporting,setExporting]=useState<Kind|"bundle"|null>(null);
  const [tour,setTour]=useState(false);
  const [tab, setTab] = useState<Tab | null>(null);

  useEffect(() => {
    setReviewer(localStorage.getItem("reviewer") ?? "");
    getCase().then(data=>{
      if(!data?.case || !data.gate)throw Error();
      if(data.identity){setAccount(data.identity);setReviewer(data.identity.name)}
      setV(data);
      if(location.hash==="#review")setTimeout(()=>document.getElementById("review")?.scrollIntoView(),120);
    }).catch(()=>setErr(e=>({...e,load:"Could not open this case. Check the server or choose another review."})));
    const q = new URLSearchParams(window.location.search);
    if (q.get("view")) setViewing(q.get("view"));
    function readStep(){
      const params=new URLSearchParams(location.search);
      setTour(params.get("tour")==="1");
      const requested=params.get("tab");
      setTab(requested&&["needs","facts","working","market","policy","evidence","risks","audit"].includes(requested)?requested as Tab:null);
    }
    readStep();
    window.addEventListener("popstate",readStep);
    return ()=>window.removeEventListener("popstate",readStep);
  }, []);

  const post = useCallback(async (body: object, errKey: string) => {
    if("reviewer" in body && reviewer.trim().length<2){
      setErr(e=>({...e,[errKey]:"Enter your name at the top of the page, then retry this action."}));
      document.getElementById("reviewerName")?.focus();
      return;
    }
    const r = await postCase({...body,revision:v?.case.audit.at(-1)?.hash} as Parameters<typeof postCase>[0])
      .catch(()=>({ok:false as const,error:"Could not confirm the save. Refresh to check this revision before retrying."}));
    if (!r.ok) return setErr((e) => ({ ...e, [errKey]: r.error }));
    setErr((e) => ({ ...e, [errKey]: "" }));
    setParity("");setV(r.data as View);
  }, [v,reviewer]);

  if (!v&&err.load) return <div className="loading"><div role="alert"><p>{err.load}</p><button className="btn" onClick={()=>location.reload()}>Retry</button> {!DEMO&&<a className="issuerSwitch" href="/inbox">Deal inbox</a>}</div></div>;
  if (!v) return <div className="loading">Opening the case…</div>;
  const s = v.case;
  const g = v.gate;
  const comparisons=reconcile(s);
  async function download(kind:Kind|"bundle"){
    if(exporting)return;
    setExporting(kind);setParity("");
    try{
      setErr(e=>({...e,files:""}));
      let blob:Blob, name:string;
      if(DEMO&&kind!=="bundle"){
        const f=await (await import("@/lib/templates/pack")).renderPack(s,kind);
        blob=new Blob([f.bytes],{type:f.type}); name=f.name;
      }else{
        const response=await fetch(caseUrl("/api/case/export?kind="+kind+"&revision="+s.audit.at(-1)?.hash));
        if(!response.ok){
          if(response.status===409)throw Error("The case has changed. Refresh and download the current revision.");
          const message=response.headers.get("content-type")?.includes("text/plain")?await response.text():"";
          throw Error(message&&message.length<300?message:kind==="working"?"The workbook could not be generated. Check the bid inputs and try again. You can still download the exception report.":"Download failed. Check the server and try again.");
        }
        name=response.headers.get("content-disposition")?.split('"')[1]??kind;
        blob=await response.blob();
        if(kind==="working"||kind==="bundle"){
          const check=response.headers.get("X-Calc-Parity")??"";
          setParity(check==="no-formulas"?"No formulas to recalculate. Confirm financial inputs or save a bid comparison.":check.startsWith("matched-")?"LibreOffice confirmed "+check.slice(8)+" formulas.":"Built-in checks passed. Independent recalculation was unavailable.");
        }
      }
      const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch(e){setErr(prev=>({...prev,files:e instanceof Error?e.message:"Download failed. Please retry."}))}
    finally{setExporting(null)}
  }
  const verified = s.fields.filter((f) => f.record.validationStatus === "verified").length;
  const pending = s.exceptions.filter((e) => !e.resolved);
  const category=(e:typeof pending[number])=>{
    const reading=s.upload?.candidates[e.id.slice(4)];
    if(reading?.alternatives?.length)return "Conflicting sources";
    if(reading?.value!==undefined)return "Check reading";
    if(/price_band|anchor|lot_size/.test(e.id))return "Check filings";
    return "Missing evidence";
  };
  const groups=["All","Critical","Conflicting sources","Check reading","Check filings","Missing evidence"];
  const includes=(e:typeof pending[number],key:string)=>key==="All"||(key==="Critical"?e.severity==="critical":category(e)===key);
  const filter=pending.some(e=>includes(e,queueFilter))?queueFilter:"All";
  const done = s.exceptions.filter((e) => e.resolved);
  const settled = g.checks.filter((c) => c.status !== "manual_review").length;
  const flags = v.risks.filter((r) => r.triggered).length;


  const resume:Tab=g.chainBrokenAt!==null?"audit":pending.length?"needs":!s.filing||!s.anchorNotice?"evidence":!s.scenario?"working":"policy";
  const active:Tab=tab??resume;
  const company = s.issuerName.replace(/ (India )?Limited$/i, "");

  const order:Tab[]=["needs","evidence","working","policy","risks"];
  const step=order.indexOf(active);
  const instructions:Record<Tab,string>={
    needs:pending.length?"Check the cited PDF page. Confirm a matching proposal or give a corrected value, source and reason. Leave unknowns open.":"All exceptions cleared. Check the supporting filings next.",
    evidence:s.filing&&s.anchorNotice?"Both notices are attached. Check them against the PDFs, then compare bids.":"Check the price band and anchor letter. Accept only matching notices. You can continue with a draft if one is missing.",
    working:"Check prices, lot size and budget. Click Save comparison to include the result in your draft.",
    policy:"Check failed rules and missing inputs. Attach internal exposure only if available.",
    risks:"Check committee risks. Download the Excel working and Word note from Files. Unresolved items stay in the draft.",
    audit:"Review who changed the case and why. Download the audit log in Files.",
    facts:"Select a field to inspect evidence. Resolve missing values in Needs you.",
    market:"Optional. Add dated peer evidence if available."
  };
  const next=active==="facts"||active==="audit"?resume:active==="market"?"policy":step>=0?order[step+1]:undefined;
  const labels:Record<Tab,string>={needs:"Review figures",evidence:"Review filings",working:"Compare bids",policy:"Check policy",risks:"Review risks",facts:"Facts",audit:"Audit",market:"Market"};
  function go(k:Tab,guided=tour){
    setTour(guided);
    setTab(k);
    const url=new URL(location.href);url.searchParams.set("tab",k);
    if(guided)url.searchParams.set("tour","1");else url.searchParams.delete("tour");url.hash="review";
    if(url.href!==location.href)history.pushState(null,"",url);
    requestAnimationFrame(()=>{
      const guide=document.getElementById("review");
      guide?.focus({preventScroll:true});
      guide?.scrollIntoView();
    });
  }
  const headline = s.approval
    ? ["Approved by two people.", "Ready for the committee."]
    : pending.length
      ? [`${company} IPO.`, `${pending.length} ${pending.length === 1 ? "item needs" : "items need"} you.`]
      : ["No open exceptions.", g.canGenerate?"Ready for a checker.":"Policy review pending."];

  return (
    <>
      <header className="nav">
        <div className="brand"><Logo /> Gatekeeper</div>
        <div className="case-name">{s.issuerName}</div>
        {!DEMO&&<a className="issuerSwitch" href="/inbox">Deal inbox</a>}
        {!DEMO&&!s.upload&&<a className="issuerSwitch" href={s.sourceFile==="Milestone_RHP.pdf"?"/?tab=evidence":"/?issuer=milestone&tab=evidence"}>{s.sourceFile==="Milestone_RHP.pdf"?"Open Tonbo":"Open Milestone Gears"}</a>}
        <div className="spacer" /><ThemeToggle/>
        <label className="who">
          <span>You are</span>
          {account&&<small>{account.role}</small>}<input readOnly={!!account} id="reviewerName" minLength={2} placeholder="Your name" value={reviewer} onChange={(e) => { setReviewer(e.target.value); localStorage.setItem("reviewer", e.target.value); }} />
        </label>
        <div className={`gate ${g.canGenerate ? "open" : ""} ${s.approval ? "signed" : ""}`}>
          <i />{s.approval ? "Approved" : g.canGenerate ? "Ready to approve" : g.openExceptions ? `Locked, ${g.openExceptions} open` : "Policy review"}
        </div>
      </header>

      <main className="wrap">
        {s.upload?.simulation&&<div className="banner">Fictional training case · No securities are offered.</div>}
        {s.isSample && <div className="banner">Sample data. Run the extraction to load the real RHP.</div>}
        {DEMO && <div className="banner demo">Tonbo replay · Changes stay in this browser. Draft only until policy and exposure evidence are available.</div>}

        <section className="hero">
          <div className="hero-text">
            <h1><span className="dim">{headline[0]}</span><span className="bright">{headline[1]}</span></h1>
            <p className="lede">{s.approval ? "Every number traced to its page. Maker and checker both on record." : "Inspect cited facts, compare bids and resolve exceptions. Policy review stays separate from investment decisions."}</p>
            <dl className="kpis">
              <div><dt>{verified}<small>/{s.fields.length}</small></dt><dd>accepted fields</dd></div>
              <div><dt>{settled}<small>/{g.checks.length}</small></dt><dd>policy checks settled</dd></div>
              <div><dt>{flags}</dt><dd>risks for the committee</dd></div>
              <div><dt className={g.chainBrokenAt === null ? "" : "bad"}>{g.chainBrokenAt === null ? "Intact" : "Broken"}</dt><dd>audit log, {s.audit.length} events</dd></div>
            </dl>
          </div>
          <FieldMap fields={s.fields} />
        </section>

        {s.workflow && <Stepper steps={s.workflow.steps} />}

        <div id="review" tabIndex={-1} className="panel reviewGuide">
          {tour&&step>=0&&<nav className="walkSteps" aria-label="Five-step walkthrough">
            {order.map((k,i)=><button key={k} aria-current={k===active?"step":undefined} onClick={()=>go(k)}>{i+1} · {["Needs you","Filings","Bid sizing","Policy","Risks"][i]}</button>)}
          </nav>}
          <div><b>{step>=0?"Step "+(step+1)+" of 5 · ":""}{labels[active]}</b><p>{reviewer.trim().length<2&&["needs","evidence","working","market","policy"].includes(active)&&<>Before saving, <button className="sourceLink" onClick={()=>document.getElementById("reviewerName")?.focus()}>enter your name</button>. </>}{instructions[active]}</p>
          {tour&&step>=0&&<p className="walkTip" aria-live="polite">{[
            pending.length?pending.length+" open. Start with the first flagged figure below. Use Clear only with a source and a reason. Just exploring? Next leaves the case unchanged.":"No figures are waiting for you. Choose Next to inspect the notices.",
            "Select a notice below. Match the issuer and date to the original PDF before choosing Accept into draft. A replacement can reset bid sizing.",
            "Compare the floor and cap prices. Check how many whole lots fit the budget and how much cash remains. "+(s.scenario?"A comparison is already saved.":"You can switch tabs to compare figures. Save before refreshing or changing the case."),
            "Look at each failed or pending check. A missing exposure balance is unknown, even if every other check passes. Use the latest dated internal figures.",
            "Read the risk checklist and record anything the committee needs to investigate. "+pending.length+" open exceptions. "+(s.scenario?"Bid comparison saved.":"No saved bid comparison.")+" The ZIP includes Excel, the IC note, exceptions and the audit log."
          ][step]}</p>}
          {s.upload?.assistance&&active==="needs"&&<p role="status">{s.upload.assistance}</p>}
          {s.upload&&active==="needs"&&<p>{s.upload.pages} pages · {pending.filter(e=>s.upload?.candidates[e.id.slice(4)]?.value!==undefined).length} proposals to check · {s.upload.lowText.length} pages with limited text. Check these manually.</p>}</div>
          <button className="sourceLink" onClick={()=>go(tour?active:"needs",!tour)}>{tour?"Exit guide":"Start 5-step guide"}</button>
          {tour&&step>0&&<button className="sourceLink" onClick={()=>go(order[step-1]!)}>← Back</button>}
          {next&&next!==active&&<button className="sourceLink" onClick={()=>go(next)}>Next · {labels[next]} →</button>}
          {tour&&step===4&&!DEMO&&<button className="btn" disabled={!!exporting} onClick={()=>download("bundle")}>{exporting==="bundle"?"Checking formulas…":"Download ZIP"}</button>}
          {tour&&step===4&&parity&&<p role="status">{parity}</p>}
          {tour&&step===4&&err.files&&<p role="alert">{err.files}</p>}
          <a className="issuerSwitch" href="#files">{s.approval?"Download files":"Download draft"} ↓</a>
        </div>
        <section className="layout">
          <div className="panel main">
            <nav className="tabs" aria-label="Review sections" role="tablist">
              {([
                ["needs", "Needs you", pending.length],
                ["evidence","Filings",Number(!!s.filing)+Number(!!s.anchorNotice)],
                ["facts", "Facts", s.fields.length],
                ["working","Bid sizing",s.scenario?"✓":""],
                ["market","Market",s.market?"✓":""],
                ["policy", "Policy", g.checks.length],
                ["risks", "Risks", flags],
                ["audit", "Audit log", s.audit.length],
              ] as [Tab, string, number|string][]).map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={active === k} className={active === k ? "on" : ""} onClick={() => go(k)}>{label}<em>{n}</em></button>
              ))}
            </nav>

            {active === "needs" && (
              <div className="list">
                {(!s.filing || !s.anchorNotice) && <button className="sourceLink" onClick={()=>go("evidence")}>Review published price bands and anchor allocations →</button>}
                {pending.length === 0 && <div className="empty"><b>Nothing left to clear.</b><span>{g.reason}</span></div>}
                {pending.length>1&&<div className="queueFilters" role="group" aria-label="Filter open exceptions">
                  {groups.map(name=>{
                    const count=pending.filter(e=>includes(e,name)).length;
                    return count>0&&<button className="issuerSwitch" key={name} aria-pressed={filter===name} onClick={()=>selectQueue(name)}>{name} · {count}</button>
                  })}
                </div>}
                {pending.map((e) => <div key={e.id} hidden={!includes(e,filter)}>
                  <ExceptionCard candidate={s.upload?.candidates[e.id.slice(4)]} key={e.id} title={s.fields.find((f) => f.key === e.relatedField)?.record.fieldName ?? e.relatedField ?? e.id} desc={e.description} severity={e.severity}
                    suggestion={e.suggestion} dictation={v.tools.deepgram} error={err[e.id]} onResolve={(value, rationale, locator) => post({ action: "resolve", locator, id: e.id, reviewer, value, rationale }, e.id)} />
                </div>)}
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
              <><Trends fields={s.fields}/><table className="facts">
                <thead><tr><th>Fact</th><th>Value</th><th>Page</th><th /></tr></thead>
                <tbody>
                  {s.fields.map((f) => <FieldRow key={f.key} f={f} open={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)} onShow={setViewing}
                    review={f.key.startsWith("statement_")&&f.record.validationStatus==="flagged"&&f.record.value!==null&&
                      <ExceptionCard title={f.record.fieldName} desc="Single source. Check the period and amount in INR million before confirming." severity="non_critical" candidate={s.upload?.candidates[f.key]} dictation={v.tools.deepgram} error={err["EXC-"+f.key]}
                        onResolve={(value,rationale,locator)=>post({action:"resolve",locator,id:"EXC-"+f.key,reviewer,value,rationale},"EXC-"+f.key)} />} />)}
                </tbody>
              </table></>
            )}

            {active === "evidence" && <EvidenceDesk reviewer={reviewer} s={s} post={post} error={err.evidence} refresh={async()=>setV(await getCase())}/>}
            <div hidden={active!=="working"}><Working key={s.audit.length} s={s} error={err.scenario} save={data=>post({action:"scenario",reviewer,data},"scenario")}/></div>
            {active === "market" && <MarketPanel key={s.audit.length} s={s} error={err.market} save={data=>post({action:"market",reviewer,data},"market")}/>}
            {active === "policy" && (
              <div className="rows">
                <p className="sub">{s.policy?"Draft UC2 checks plus separate policy comparison · "+s.policy.name+" · effective "+(s.policy.effective??"unknown"):s.isSample?"Simulation only":"Draft screening against UC2. Signed policy pending."}</p>{s.policy&&<a className="sourceLink" href={caseUrl("/api/uploads?source="+s.policy.hash)}>Download policy PDF</a>}
                {!DEMO&&!s.isSample&&<ExposurePanel key={s.audit.length} s={s} save={data=>post({action:"exposure",reviewer,data},"exposure")} error={err.exposure}/> }
                <div className="policySummary">
                  {(["pass","fail","conditional","manual_review"] as const).map(status=>{
                    const n=g.checks.filter(c=>c.status===status).length;
                    return <div key={status}><span>{STATUS_WORD[status]}</span><strong>{n}</strong>
                      <div className="measure"><i className={status} style={{width:(100*n/Math.max(g.checks.length,1))+"%"}}/></div>
                    </div>
                  })}
                </div>
                {g.checks.map((c) => (
                  <div className="row" key={c.rule}>
                    <div><b>{c.rule}</b><small>{c.threshold} · {c.policyClause}</small></div>
                    <span className="val">{fmt(c.actualValue)}</span>
                    <span className={`chip ${c.status}`}>{STATUS_WORD[c.status] ?? c.status}</span>
                  </div>
                ))}
                {comparisons.length>0&&<div className="desk">
                  <h3>RHP comparison · {comparisons.filter(r=>r.status==="Match").length}/{comparisons.length} match</h3>
                  <p>{noteFor(s)}</p>
                  {comparisons.map(r=><details key={r.name}>
                    <summary>{r.name} · {r.result===null?"—":r.result.toFixed(2)+r.unit} · {r.status}</summary>
                    <p>{r.label} · {fmt(r.a.value)} million · {r.a.source}</p>
                    <p>{r.basis} · {fmt(r.b.value)} million · {r.b.source}</p>
                    <p>{r.growth?"(Current − prior) / prior":"Numerator / denominator"}{r.scale===100?" × 100":""} · reported {r.reported.toFixed(2)}{r.unit}</p>
                    {!DEMO&&<a href={caseUrl("/api/filings/rhp?page="+r.page)} target="_blank" rel="noreferrer">Check PDF page {r.page} ↗</a>}
                  </details>)}
                </div>}
                <h3 className="sub">Analyst ratios · operating revenue, gross debt and closing equity</h3>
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
                    <code>{a.hash.slice(0, 10)}
                    {!DEMO && a.version<s.audit.length && (a.action.startsWith("resolved ")||a.action==="saved bid scenario"||a.action==="attached market snapshot"||a.action.startsWith("accepted ")) &&
                      <a style={{color:"var(--amber)",display:"block"}} href={caseUrl("/api/case/export?kind=working&history="+a.hash)}>Prior working</a>}</code>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="side">
            <Approval canGenerate={g.canGenerate} reason={g.reason} approval={s.approval} dictation={v.tools.deepgram} error={err.approve} open={pending.length}
              onApprove={(rec) => post({ action: "approve", reviewer, recommendation: rec }, "approve")} />

            <div id="files" className="panel files">
              <h2>Files</h2>
              {([["working","xls","IPO Working","Excel"],["note","doc","IC Note","Word"],["exceptions","log","Exceptions","CSV"],["audit","log","Audit log","JSON"]] as const).map(([kind,icon,title,desc])=>
                <button className="fileDownload" key={kind} disabled={!!exporting} aria-busy={exporting===kind} onClick={()=>download(kind)}><FileIcon kind={icon}/><span>{title}<small>{exporting===kind?(kind==="working"?"Checking formulas…":"Preparing…"):desc}</small></span></button>)}
              {!DEMO&&<NotePreview key={s.audit.at(-1)?.hash} url={caseUrl("/api/case/export?kind=note&revision="+s.audit.at(-1)?.hash)}/>}
              {!DEMO&&<button className="btn" disabled={!!exporting} onClick={()=>download("bundle")}>{exporting==="bundle"?"Checking formulas…":"Download all (.zip)"}</button>}
              <small>Revision {s.audit.length} · {s.audit.at(-1)?.hash.slice(0,10)}</small>
              {parity&&<small role="status">{parity}</small>}
              {err.files&&<p role="alert" className="err">{err.files}</p>}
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
            {!s.upload&&s.sourceFile!=="Milestone_RHP.pdf"&&<button className="reset" onClick={() => confirm("Start the case again from the fresh extraction?") && post({ action: "reset" }, "reset")}>Start the case again</button>}
          </aside>
        </section>
      </main>
      {viewing && <SourceViewer k={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function Logo(){return <span className="logo" aria-hidden/>}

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

function FieldRow({ f, open, onClick, onShow, review }: { review?:React.ReactNode; f: CaseState["fields"][number]; open: boolean; onClick: () => void; onShow: (k: string) => void }) {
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
          <small>{r.sourceFile} · {r.pageOrSection}</small><q>{f.quote ?? "Not stated in the document."}</q>
          {review}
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

function ExceptionCard(p: { candidate?:NonNullable<CaseState["upload"]>["candidates"][string]; title: string; desc: string; severity: string; suggestion?: Suggestion; dictation: boolean; error?: string; onResolve: (v: string, r: string, locator:string) => void }) {
  const [value, setValue] = useState("");
  const [locator,setLocator]=useState("");
  const [why, setWhy] = useState("");
  return (
    <div className={`exc ${p.severity}`}>
      <div className="exc-head"><b>{p.title}</b><span className={`chip ${p.severity}`}>{STATUS_WORD[p.severity] ?? p.severity}</span></div>
      <p title={p.desc}>{plain(p.desc)}</p>
      {p.candidate&&<div className="candidate">
          <p>{p.candidate.quote}</p>
          {p.candidate.alternatives?.map((reading,i)=><div key={i}>
            <p>{reading.quote}</p>
            <a target="_blank" rel="noreferrer" href={caseUrl("/api/filings/rhp?page="+reading.page)}>Check PDF page {reading.page} ↗</a>
            <button type="button" className="btn" onClick={()=>{setValue(String(reading.value));setLocator("RHP p."+reading.page);setWhy("")}}>Use {String(reading.value).length>50?"quoted text":reading.value} · {reading.period}</button>
          </div>)??<a target="_blank" rel="noreferrer" href={caseUrl("/api/filings/rhp?page="+p.candidate.page)}>Check PDF page {p.candidate.page} ↗</a>}
          {p.candidate.value!==undefined&&<button className="btn" disabled={!!(value||why||locator)} onClick={()=>{
            const c=p.candidate!;
            p.onResolve(String(c.value),"Reviewer confirmed the proposed "+(c.period??"RHP")+" value against the cited disclosure.","RHP p."+c.page);
          }}>Confirm {String(p.candidate.value).length>50?"quoted text":p.candidate.value} · {p.candidate.period}</button>}
        </div>}
        {p.suggestion && <SuggestionBox s={p.suggestion} onUse={(v, w) => { setValue(v); setWhy(w); }} />}
      <div className="form"><input className="grow" aria-label="Evidence locator" placeholder="Source file and page, section or dated notice" value={locator} onChange={e=>setLocator(e.target.value)}/></div>
      <div className="form">
        <input aria-label="Value" placeholder={p.severity === "critical" ? "Correct value" : "Value (optional)"} value={value} onChange={(e) => setValue(e.target.value)} />
        <input aria-label="Reason" className="grow" placeholder="Why, and where you found it" value={why} onChange={(e) => setWhy(e.target.value)} />
        <Mic enabled={p.dictation} onText={(t) => setWhy((w) => (w ? `${w} ${t}` : t))} />
        <button className="btn" onClick={() => p.onResolve(value, why, locator)}>Clear</button>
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
          <p className="state">{p.canGenerate ? "Unlocked. Written and signed by the checker, never the AI." : p.reason}</p>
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
