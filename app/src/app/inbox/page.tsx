"use client";
import ThemeToggle from "../ThemeToggle";
import "./inbox.css";
import {useEffect,useState,useRef} from "react";



async function submitFiles(data:FormData){
 const res=await fetch("/api/uploads",{method:"POST",body:data});
 const out=await res.json().catch(()=>null);
 if(!res.ok||!out?.id)throw Error(out?.error??"The upload did not finish. Check the local server and try again.");
 window.location.assign("/?case="+out.id+"&tab=needs&tour=1#review");
}
type Entry={
 issuerName:string;sourceFile:string;simulation:boolean;revision:number;lastEdit?:string;approval:boolean;
 filing:boolean;anchorNotice:boolean;scenario:boolean;asOf?:string;openExceptions:number;
 chainBrokenAt:number|null;failed:number;manual:number
};
function Deal({milestone,id}:{milestone:boolean;id?:string}){
 const [v,set]=useState<Entry|null>(null);
 const [failed,fail]=useState(false);
 const [reading,setReading]=useState(false);
 const [issue,setIssue]=useState("");
 const search=id?"?case="+id:milestone?"?issuer=milestone":"";
 useEffect(()=>{fetch("/api/case"+search+(search?"&":"?")+"summary=1",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(set).catch(()=>fail(true))},[search]);
 if(failed)return <article className="exc" role="alert">{id?"Uploaded case":milestone?"Milestone":"Tonbo"} could not load. Check the local server.</article>;
 if(!v)return <article className="exc">Loading case…</article>;
 const s=v,g=v;
 const flags=g.failed;
 const tab=id&&g.openExceptions?"needs":!s.filing||!s.anchorNotice?"evidence":!s.scenario?"working":g.openExceptions?"needs":"policy";
 const href=(key:string)=>"/"+(search?search+"&":"?")+"tab="+key;
 return <article className="exc">
 <div className="dealMeta"><small>{g.chainBrokenAt!==null?"Audit damaged":s.approval?"Simulated approval":s.simulation?"Training draft":"Draft"} · Revision {s.revision}{id?" · "+id.slice(0,8):""}</small>{g.openExceptions>0&&<span>{g.openExceptions} open</span>}</div>
 <h3>{s.issuerName}</h3><p>{s.sourceFile}</p>
 <dl>{([["Filings",Number(!!s.filing)+Number(!!s.anchorNotice)+" / 2 accepted","evidence"],["Bid sizing",s.scenario?"Saved":"Pending","working"],["Open exceptions",g.openExceptions,"needs"],["Policy",flags+" failed · "+g.manual+" pending","policy"],["Internal exposure",s.asOf??"Not supplied","policy"],["Audit history",s.lastEdit?.slice(0,10),"audit"]] as const).map(([name,value,target])=><div key={name}><dt><a href={href(target)+"#review"}>{name}</a></dt><dd>{value}</dd></div>)}</dl>
 <a className="btn" href={href(g.chainBrokenAt!==null?"audit":tab)+"#review"}>Continue review →</a>
 {id&&g.chainBrokenAt===null&&<details>
  <summary style={{cursor:"pointer",marginTop:12}}>Re-extract RHP</summary>
  <p>Create a separate draft from this RHP only. Your existing review, decisions and supporting files stay in the original case.</p>
  <button className="btn" disabled={reading} onClick={async()=>{
    setReading(true);setIssue("");
    const data=new FormData();data.set("reextract",id);
    try{await submitFiles(data)}catch(e){setIssue(e instanceof Error?e.message:"Could not create a draft.");setReading(false)}
  }}>{reading?"Reading RHP…":"Create new draft"}</button>
  {issue&&<p role="alert">{issue}</p>}
 </details>}
 </article>
}
export default function Inbox(){
 const [judge,setJudge]=useState(false);
 const [assisted,enable]=useState<string|null>(null);
 const [ids,list]=useState<string[]>([]);
 const [limit,showMore]=useState(6);
 const [error,fail]=useState("");
 useEffect(()=>{fetch("/api/uploads",{cache:"no-store"}).then(r=>r.json()).then(d=>{if(!Array.isArray(d.ids))throw Error();list(d.ids);enable(d.assisted??null);setJudge(d.judge===true)}).catch(()=>fail("Could not load saved uploads."))},[]);
 return <>
 <section className="city" id="inbox">
  <div className="bulletin">Gatekeeper &nbsp; / &nbsp; Treasury workspace</div>
  <header><div className="brand"><span className="logo" aria-hidden/>Gatekeeper</div>
   <nav aria-label="Deal inbox"><ThemeToggle/>{ids.length>0&&<a href="#saved">Saved deals</a>}<a href="#examples">Example cases</a><a href="#start">New review ↗</a></nav>
  </header>
  <div className="intro"><small>IPO investment review</small>
  <h1>From prospectus to<br/>committee note.</h1>
  <p>Check IPO filings, size your bid and draft the investment committee note.</p>
  <a href="#start" className="btn">Upload RHP ↗</a><a href="/?issuer=milestone&tab=needs&tour=1#review" className="secondary">Try the 5-step guide →</a></div>
  <div className="fragments" aria-hidden>{Array.from({length:600},(_,i)=>{
    const noise=((i*7919+i*i*31)%1009)/505-1;
    const x=i%100, y=Math.floor(i/100);
    const height=1+4*Math.pow(Math.abs(x-50)/50,3);
    return y<height+noise*2?<i key={i} style={{bottom:y+"vw",left:x+"vw",opacity:.24+Math.abs(noise)*.55,animationDelay:-(i%13)*.4+"s"}}/>:null;
  })}</div>
 </section>
 <main className="dealInbox">
 <div id="start" className="sectionTitle"><small>01 / Deal inbox</small><h2>Start a review</h2></div>
 {judge&&<p>Demo workspace · Use public or fictional files only. Your drafts are linked to this browser for up to 24 hours.</p>}
 <Upload assisted={assisted}/>
 {error&&<p role="alert">{error}</p>}
 {ids.length>0&&<section id="saved" className="panel"><h2>Your uploads</h2><div className="dealGrid">{ids.slice(0,limit).map(id=><Deal key={id} milestone={false} id={id}/>)}</div>
 {limit<ids.length&&<button className="btn" onClick={()=>showMore(n=>n+6)}>Show more deals · {ids.length-limit} remaining</button>}</section>}
 <section id="examples" className="panel"><h2>Example cases</h2>
 <div className="dealGrid"><Deal milestone/><Deal milestone={false}/></div></section>
 <Intake/></main></>
}

type Report={file:string;sha256:string;checkedAt:string;method:string;pages:number;lowTextPages:number[];verified:number;fields:{key:string;page:string|number|null;status:string}[]};
function Intake(){
 const file=useRef<HTMLInputElement>(null);
 const [issuer,choose]=useState("milestone");
 const [report,show]=useState<Report>();
 const [status,say]=useState("");
 const [busy,lock]=useState(false);
 async function run(){
  lock(true);show(undefined);say("Reading and checking the source PDF…");
  try{
   const f=file.current?.files?.[0];
   if(f&&f.size>32*1024*1024)throw Error("Choose a supported PDF under 32 MB.");
   const hash=f?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await f.arrayBuffer())),v=>v.toString(16).padStart(2,"0")).join(""):undefined;
   const res=await fetch("/api/intake",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({issuer,hash})});
   const data=await res.json();
   if(!res.ok)throw Error(data.error);
   show(data);say((f?"PDF fingerprint matched. ":"")+data.method+". Review history unchanged.");
  }catch(e){say(e instanceof Error?e.message:"Check failed.")}
  finally{lock(false)}
 }
 return <details className="panel intake"><summary>Verify an example RHP</summary>
 <p>Recheck the local PDF or select your own copy to compare its fingerprint. This optional check compares the two examples only. Use Upload RHP above for a new issuer. The file stays on your device.</p>
 <fieldset disabled={busy}><select aria-label="RHP issuer" value={issuer} onChange={e=>{choose(e.target.value);show(undefined);say("")}}>
 <option value="milestone">Milestone Gears</option><option value="tonbo">Tonbo Imaging</option></select>
 <input aria-label="Optional RHP PDF" type="file" accept=".pdf" ref={file} onChange={()=>{show(undefined);say("")}}/>
 <button className="btn" onClick={run}>Check RHP</button></fieldset>
 <p role="status">{status}</p>
 {report&&<><b>{report.pages} pages · {report.verified} of {report.fields.length} fields verified</b>
 <p>Pages with limited text · {report.lowTextPages.join(", ")||"None"}</p>
 <p style={{overflowWrap:"anywhere"}}>SHA-256 · {report.sha256}</p>
 <a download={report.file+".check.json"} href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(report,null,2))}>Download verification report</a></>}
 </details>
}

function Upload({assisted}:{assisted:string|null}){
 const [ready,setReady]=useState(false);
 const [job,setJob]=useState("");
 const [stage,setStage]=useState("");
 const [retry,retryPoll]=useState(0);
 useEffect(()=>{
  setReady(true);
  const key=localStorage.getItem("gatekeeper.import");
  if(key){setJob(key);lock(true);setStage("Reconnecting to your review…")}
 },[]);
 useEffect(()=>{
  if(!job)return;
  let closed=false,timer:ReturnType<typeof setTimeout>;
  async function poll(){
   try{
    const res=await fetch("/api/imports?job="+encodeURIComponent(job),{method:"POST"});
    const state=await res.json();
    if(closed)return;
    if(state.error||state.id){
     if(localStorage.getItem("gatekeeper.import")===job)localStorage.removeItem("gatekeeper.import");
     setJob("");
     if(state.error){fail(state.error);lock(false);return}
     window.location.assign("/?case="+state.id+"&tab=needs&tour=1#review");
     return;
    }
    if(!state.stage)throw Error();
    setStage(state.stage);
    timer=setTimeout(poll,1200);
   }catch{if(!closed)fail("Connection interrupted. Reconnect to check your existing upload.")}
  }
  void poll();
  return ()=>{closed=true;clearTimeout(timer)};
 },[job,retry]);
 const [busy,lock]=useState(false);
 const [error,fail]=useState("");
 const [files,setFiles]=useState<File[]>([]);
 const picker=useRef<HTMLInputElement>(null);
 const [drag,setDrag]=useState(false);
 function add(items:FileList|null){
  if(!items?.length||busy)return;
  const next=[...files,...Array.from(items)];
  if(next.some((f,i)=>next.slice(0,i).some(a=>a.name===f.name&&a.size===f.size&&a.lastModified===f.lastModified))){fail("This file is already selected. Remove the original first to replace it.");return}
  if(next.some(f=>/[.]json$/i.test(f.name)&&f.size>32768)){fail("Budget JSON must be 32 KB or smaller.");return}
  if(next.filter(f=>/[.]pdf$/i.test(f.name)).length>4||next.length>5||next.filter(f=>/\.json$/i.test(f.name)).length>1){fail("Choose up to four PDFs and one budget JSON file.");return}
  if(next.some(f=>!f.size||!/[.](pdf|json)$/i.test(f.name))){fail("Choose nonempty PDF or JSON files.");return}
  if(next.reduce((n,f)=>n+f.size,0)>48*1024*1024){fail("Choose files under 48 MB combined.");return}
  setFiles(next);fail("");
 }
 return <form className="inboxUpload" method="post" onSubmit={async e=>{
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  if(!files.some(f=>/[.]pdf$/i.test(f.name))){fail("Choose an RHP PDF to start.");return}
  data.delete("pdf");
  files.forEach(f=>data.append("pdf",f));
  lock(true);fail("");
  try{
   setStage("Sending documents…");
   const result=await fetch("/api/imports",{method:"POST",body:data});
   const info=await result.json();
   if(!info.job)throw Error(info.error??"Could not start review.");
   localStorage.setItem("gatekeeper.import",info.job);
   setStage("Queued for review");setJob(info.job);
  }catch(e){fail(e instanceof Error?e.message:"Upload failed. Check the local server.");lock(false)}
 }}>
 <fieldset className="panel" disabled={busy||!ready}>
 <h2>Red herring prospectus</h2>
 <input ref={picker} hidden aria-label="RHP and supporting documents" name="pdf" type="file" multiple accept=".pdf,.json" onChange={e=>{add(e.target.files);e.target.value=""}}/>
 <button type="button" className={"dropRhp"+(drag?" dragging":"")} onClick={()=>picker.current?.click()}
 onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);add(e.dataTransfer.files)}}>
 <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
 <strong>{files.length?"Add more files":"Drop your RHP here or browse files"}</strong>
 <small>Searchable PDF · 48 MB combined</small></button>
 <div aria-live="polite">{files.map((f,i)=><div className="pickedFile" key={i}>{f.name}<button type="button" aria-label={"Remove "+f.name} onClick={()=>{setFiles(files.filter((_,n)=>n!==i));fail("")}}>×</button></div>)}</div>
 {assisted&&<label><input type="checkbox" name="assisted"/> Ask {assisted} for missing readings. Sends up to 18 selected RHP text excerpts externally and may incur charges. Use only with authorised public filings.</label>}
 <div className="issuerLine"><label>Issuer name <small>(optional)</small><input name="issuer" placeholder="Detect from PDF" maxLength={160}/></label>
 <button className="btn" type="submit">{busy?"Reading PDF…":"Upload RHP →"}</button></div>
 <small>Files stay on this review server. For live deals, Gatekeeper checks Axis Capital for missing notices.</small>
 {busy&&<p role="status">{stage} {job&&"You can leave this page and return to the inbox."}</p>}
 {error&&<p role="alert">{error}</p>}
 </fieldset>{job&&error&&<button type="button" className="btn" onClick={()=>{fail("");retryPoll(n=>n+1)}}>Reconnect</button>}
 <aside className="panel files"><h2>Supporting files <small>Optional</small></h2>
 {[["Price band notice","PDF","xls"],["Anchor allocation","PDF","doc"],["Investment policy","PDF","log"],["Budget and exposure","JSON","log"]].map(([name,ext,kind])=>
 <button className="fileDownload" key={name} type="button" disabled={busy} onClick={()=>picker.current?.click()}>
 <span className={"ficon "+kind} aria-hidden>{ext}</span><span>{name}<small>{ext==="JSON"?"Budget and limits":name==="Investment policy"?"Rules for review":name==="Price band notice"?"Price range and lot size":"Investor allocations"}</small></span><span aria-hidden>+</span></button>)}
 </aside>
 </form>
}
