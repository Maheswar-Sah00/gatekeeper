"use client";
import {isMilestone,milestoneUrl,addendumUrl} from "@/lib/ingestion/milestone";
import {ownership} from "@/lib/case/ownership";
import {useState} from "react";
import {caseUrl,DEMO} from "@/lib/client/api";
import type {CaseState} from "@/lib/case/case";
import {anchorLines,examples,conflicts,guidedChecks,type Evidence} from "@/lib/ingestion/evidence";

export function EvidenceDesk({s,reviewer,post,error,refresh}:{s:CaseState;reviewer:string;post:(body:object,key:string)=>Promise<void>;error?:string;refresh:()=>Promise<void>}){
 const holdings=ownership(s);
 const sources=s.upload?[...examples(s).filter(e=>"book" in e?!s.anchorNotice:!s.filing),...(s.filing?[s.filing]:[]),...(s.anchorNotice?[s.anchorNotice]:[])]:examples(s);
 const [selected,select]=useState<string>();
 const [uploaded,upload]=useState<{id:string;evidence:Evidence}>();
 const [rationale,setReason]=useState("");
 const [problem,fail]=useState("");
 const [busy,setBusy]=useState(false);
 const source=uploaded?.evidence??sources.find(e=>e.hash===selected)??sources[0];
 const book=source&&"book" in source?source.book:null;
 const same=!!source&&source.issuer===s.issuerName&&!s.isSample;
 const accepted=(book?s.anchorNotice:s.filing)?.hash===source?.hash;
 const changed=source&&same&&!accepted?conflicts(s,source):[];
 const checks=guidedChecks(s);
 async function request(body:FormData|string){
   const response=await fetch(caseUrl("/api/filings"),{method:"POST",headers:typeof body==="string"?{"Content-Type":"application/json"}:{},body});
   const json=await response.json();
   if(!response.ok)throw Error(json.error);
   return json;
 }
 async function run(fn:()=>Promise<void>){
   setBusy(true);fail("");
   try{await fn()}catch(e){fail(e instanceof Error?e.message:"Unable to complete request.");}finally{setBusy(false)}
 }
 return <div className="desk evidence">
 <h2>Filing review</h2>
 {s.upload&&!s.upload.simulation&&<div className="notice">
  <small>{s.discovery?"Public notices checked "+s.discovery.checked.slice(0,10):"Supporting documents"}</small>
  {(["price","anchor"] as const).map(kind=>{
    const saved=kind==="price"?s.filing:s.anchorNotice;
    const candidate=s.discovery?.suggestions.find(e=>("book" in e)===(kind==="anchor"));
    const linked=s.discovery?.links.some(l=>l.kind===kind);
    return <p key={kind}><b>{kind==="price"?"Price band":"Anchor allocation"}</b> · {saved?"Accepted "+saved.asOf:candidate?"Review suggestion below":linked?"Check linked PDF and import below":"Check public notices or import a PDF below"}</p>
  })}
  {s.discovery?.links.some(l=>l.kind==="prospectus"||l.kind==="basis of allotment")&&<p>Use the prospectus and allotment links for later reconciliation only. Keep the original bid figures unchanged.</p>}
 </div>}
 {s.discovery&&<><p>{s.discovery.messages.filter(m=>!(s.filing&&m.startsWith("No verified price")||s.anchorNotice&&m.startsWith("No verified anchor"))).join(" ")}</p>{s.discovery.links.map(l=><a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.url.startsWith("https://live.jmfl.com/")?"JM Financial":"Axis Capital"} · {l.kind} ↗ </a>)}</>}
 {!DEMO&&s.upload&&!s.upload.simulation&&!s.approval&&<button className="sourceLink" disabled={busy} onClick={()=>run(async()=>{await post({action:"discover"},"evidence");select(undefined);upload(undefined);setReason("")})}>Check public notices</button>}
 <p>Check the document and amounts before accepting a source. The original RHP stays unchanged.</p>
 {isMilestone(s)&&<div className="notice"><small>543 pages · local extraction · December 1, 2026</small>
 <h3>Mixed offer · ₹975 crore ceiling</h3>
 <p>₹800 crore fresh issue and ₹175 crore offer for sale. The share counts on page 81 remain open. Review the share transfer addendum before using ownership percentages.</p>
 <Allotment s={s}/>
 <a href={milestoneUrl} target="_blank" rel="noreferrer">Original RHP ↗</a>
 <a href={addendumUrl} target="_blank" rel="noreferrer">Transfer addendum ↗</a></div>}
 <div className="sourceChoices">{sources.map(item=><button key={item.hash} className={!uploaded&&source?.hash===item.hash?"picked":""} disabled={busy} onClick={()=>{select(item.hash);upload(undefined);setReason("");fail("")}}>
 <small>{item.issuer.split(" ")[0]} · {item.asOf}</small>{"book" in item?"Anchor letter":"Price band"}<small>{item.issuer!==s.issuerName?"Other issuer":item.hash===("book" in item?s.anchorNotice:s.filing)?.hash?"Accepted":"Review required"}</small></button>)}</div>
 {!DEMO&&<details><summary>Import a notice PDF</summary>
 <form onSubmit={ev=>{ev.preventDefault();const data=new FormData(ev.currentTarget);void run(async()=>{const result=await request(data);upload(result);setReason("")})}}>
 <div className="inputs">
 <label>Document<select name="kind"><option value="terms">Price band</option><option value="anchor">Anchor letter</option></select></label>
 <label>Notice date<input type="date" name="asOf" required/></label>
 <label>Issuer or publisher<input name="owner" required maxLength={120}/></label>
 </div><label>Local PDF · up to 12 MB<input type="file" name="file" accept=".pdf" required/></label>
 <p>English notices only. Files are retained locally, including those awaiting review. The issuer must match this case.</p>
 <button className="btn" disabled={busy}>Read notice</button>
 </form></details>}
 {busy&&<p role="status">Checking evidence…</p>}
 {error&&<p role="alert" className="err">{error}</p>}
 {problem&&<p className="err" role="alert">{problem}</p>}
 {source?<div className="notice">
 <small>{source.method} · {source.pages} pages</small>
 <h3>{source.name}</h3>
 <p>{source.owner} · {source.asOf}</p>
 {source.url?<a href={source.url} target="_blank" rel="noreferrer">Open original ↗</a>:s.upload&&!uploaded&&source.owner==="Local upload"?<a href={caseUrl("/api/uploads?source="+source.hash)}>Download source PDF</a>:uploaded&&<a href={"/api/filings?id="+uploaded.id}>Download source PDF</a>}
 {"book" in source?<><div className="lineList">{anchorLines(source).map(l=><p key={l}>{l}</p>)}</div>
 <details><summary>Inspect all {source.book.rows.length} allocation rows</summary>
 <div style={{overflowX:"auto"}}><table className="facts"><thead><tr><th>Name</th><th>Shares</th><th>Weight</th><th>Page</th></tr></thead><tbody>{source.book.rows.map((r,i)=><tr key={i}><td>{r.name}</td><td>{r.shares.toLocaleString("en-IN")}</td><td>{(100*r.shares/source.book.totalShares).toFixed(2)}%</td><td>{r.page}</td></tr>)}</tbody></table></div>
 </details></>:<>
 <div className="bidRows">{[["Floor","₹"+source.floor],["Cap","₹"+source.cap],["Lot",source.lot+" shares"]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
 <p>Page {source.page} · {source.excerpt}</p>
 </>}
 <details><summary>Source identity</summary><p>{source.method.includes("manually")?"Transcribed record":"PDF"} SHA-256 · {source.hash}</p><p>Recorded {source.ingestedAt}</p></details>
 {!same?<p className="over">Separate issuer · preview only. These figures cannot enter the active case.</p>:accepted?<p className="confirmed">Accepted in this revision</p>:<>
 {changed.map(c=><p className="over" key={c}>{c}</p>)}
 {!book&&s.scenario&&<p>Accepting new terms retires the saved bid comparison. You can save a revised one in Bid sizing.</p>}
 <label>Why accept this source?<input value={rationale} onChange={ev=>setReason(ev.target.value)} placeholder="Explain your decision in at least 15 characters"/></label>
 <button className="btn" disabled={busy||rationale.trim().length<15||reviewer.trim().length<2} onClick={()=>run(async()=>{
   if(uploaded){await request(JSON.stringify({id:uploaded.id,reviewer,rationale,revision:s.audit.at(-1)?.hash}));await refresh();setReason("")}
   else {await post({action:"evidence",data:source.hash,reviewer,rationale},"evidence");setReason("")}
 })}>{changed.length?"Replace after review":"Accept into draft"}</button>
 {reviewer.trim().length<2&&<p>Enter your name at the top to record a review.</p>}
 </>}

 </div>:<p>Import a matching price notice or anchor letter for this issuer.</p>}
 {holdings&&<div className="notice"><small>RHP · ownership sensitivity</small>
 <h3>Promoter group at maximum sale</h3>
 <p>{holdings.text}</p>
 <details><summary>Inspect the four seller limits</summary>
 {holdings.sellers.map(row=><p key={row.name}>{row.name} · {row.shares.toLocaleString("en-IN")} shares</p>)}
 {!DEMO&&[1,89,129].map(n=><a key={n} href={"/api/filings/rhp?page="+n} target="_blank" rel="noreferrer">Page {n} ↗</a>)}
 </details></div>}
 {checks.length>0&&<><h3>RHP review queue</h3><p>Suggested readings of the Tonbo RHP. Confirm each one against the stated page.</p>
 {checks.map(c=><div className="notice" key={c.key}><small>Tonbo RHP · PDF p.{c.page}</small>
 <h3>{s.fields.find(f=>f.key===c.key)?.record.fieldName}</h3>
 <b>{c.value}</b><p>{c.why}</p>
 {!DEMO&&<a href={"/api/filings/rhp?page="+c.page} target="_blank" rel="noreferrer">Inspect page ↗</a>}
 <button className="btn" disabled={busy||reviewer.trim().length<2} onClick={()=>run(()=>post({action:"resolve",id:"EXC-"+c.key,reviewer,value:c.value,rationale:c.why,locator:"Tonbo_RHP.pdf p."+c.page},"evidence"))}>Confirm reading</button>
 </div>)}</>}
 </div>;
}

import {allotmentFacts} from "../lib/ingestion/milestone-final";
function Allotment({s}:{s:Parameters<typeof allotmentFacts>[0]}){
 if(!s.fields.find(f=>f.key==="promoter_holding_pre_pct")?.quote?.includes("Group 6 ")||s.fields.find(f=>f.key==="pre_issue_shares")?.record.value!==90000000)return <p>Check the original capital structure before calculating ownership.</p>;
 const a=allotmentFacts(s);
 return <details><summary>14 Dec 2026 · Final allotment (excluded from bid review)</summary>
 <p>Fresh issue {a.fresh.toLocaleString("en-IN")} shares · Offer for sale {a.ofs.toLocaleString("en-IN")} shares</p>
 <p>Promoter and group holding, assuming no further transfers · {a.calculation}</p>
 <p>RHP pp. 81 and 116, transfer addendum p. 1 and <a href={a.url} target="_blank" rel="noreferrer">basis of allotment p. 1 ↗</a></p>
 {!DEMO&&s.filing&&s.anchorNotice&&["fresh_issue_shares","ofs_shares","promoter_holding_post_pct"].every(k=>s.exceptions.some(e=>e.id==="EXC-"+k&&!e.resolved))?
 <p>Separate retrospective draft · {(["working","note","exceptions","audit"] as const).map((kind,i)=><a key={kind} href={caseUrl("/api/case/export?stage=allotment&kind="+kind+"&revision="+s.audit.at(-1)!.hash)}>{["Excel","Word","CSV","Audit"][i]} ↗ </a>)}</p>
 :<p>Retrospective downloads require both notices accepted in the original case with all three allotment fields still open.</p>}
 </details>;
}
