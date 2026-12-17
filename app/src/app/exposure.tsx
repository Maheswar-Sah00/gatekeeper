import {useState} from "react";
import {snapshotForm,exposureView,exposureSchema} from "@/lib/case/exposure";
import type {CaseState} from "@/lib/case/case";

export function ExposurePanel({s,save,error}:{s:CaseState;save:(x:unknown)=>void;error?:string}){
 const [raw,set]=useState("");
 const [message,warn]=useState("");
 const [confirmed,confirm]=useState(false);
 const [busy,setBusy]=useState(false);
 const saved=exposureView(s);
 const money=(v:number)=>v.toLocaleString("en-IN",{maximumFractionDigits:2});
 let data:unknown;
 try{data=JSON.parse(raw)}catch{}
 const parsed=exposureSchema.safeParse(data);
 const preview=parsed.success?exposureView({...s,exposureSnapshot:parsed.data}):undefined;
 const current=raw?preview:saved;
 if(!s.filing||!s.scenario)return <p className="notice">Accept the price notice in Filings and save a comparison in Bid sizing to screen internal exposure.</p>;
 return <section className="notice exposureBox">
 <h3>Internal exposure · {s.scenario.asOf}</h3>
 <p>Supply pre-bid utilisation and total limits in rupees. Use the same date as the comparison. The group ceiling uses the provisional ₹50 crore rule. Saving a new comparison clears this snapshot.</p>
 <p>Optional ownership check · Supply the post-issue share count, existing bank shares or disclosed free-float shares, and a dated source. Leave unknown counts blank as null. Use zero only for a confirmed zero balance.</p>
 <button type="button" className="sourceLink" disabled={busy} onClick={async()=>{
   setBusy(true);warn("");
   try{
    const {exposureWorkbook}=await import("@/lib/case/exposure-workbook");
    const bytes=await exposureWorkbook(s.issuerName,s.scenario!.asOf);
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([bytes]));a.download="Exposure.xlsx";a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   }catch{warn("Unable to create the template. Try the JSON option.")}
   finally{setBusy(false)}
 }}>Download Excel template</button>
 <p>Fill the blue cells with plain values. Upload the completed Excel template or a JSON file to preview.</p>
 <a href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(snapshotForm(s),null,2))} download="exposure-input.json">Download blank JSON</a>
 <input type="file" aria-label="Exposure JSON or Excel workbook" disabled={busy} accept=".json,.xlsx" onChange={async e=>{
 const f=e.target.files?.[0];confirm(false);set("");warn("");
 if(!f)return;
 e.target.value="";
 if(/\.xlsx$/i.test(f.name)){
   if(f.size>262144)return warn("Choose a template under 256 KB.");
   setBusy(true);
   try{
    const {parseExposureWorkbook}=await import("@/lib/case/exposure-workbook");
    set(JSON.stringify(await parseExposureWorkbook(new Uint8Array(await f.arrayBuffer()),s.issuerName,s.scenario!.asOf)));
   }catch(ex){warn(ex instanceof Error?ex.message:"Could not read Excel. Use the blank template.")}
   finally{setBusy(false)}
   return;
 }
 if(f.size>32768)return warn("Choose a JSON file under 32 KB.");
 try{const text=await f.text();if(!text.trim())warn("Empty file.");else set(text)}catch{warn("Unable to read file.")}
 }}/>
 {raw&&!preview&&<p role="alert">{parsed.success?"Issuer or date does not match.":parsed.error.issues.slice(0,3).map(i=>i.path.join(".")+" "+i.message).join(", ")}</p>}
 {current&&<>
 <p><b>{raw?"Preview":"Saved snapshot"}</b> · {current.source} · Higher cash requirement ₹{money(current.stress)}</p>
 {current.ownership&&<p>{current.ownership.error??("Bank holding with full allotment · "+(current.ownership.bank?.actual??"Pending")+" · Free float · "+(current.ownership.publicFloat?.actual??"Pending"))}</p>}
 <div style={{overflowX:"auto"}}><table><thead><tr>{["INR","Limit","Used","Left at floor","Left at cap"].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{current.rows.map(r=><tr key={r.key}><th>{r.key}</th>{[r.limit,r.used,r.floor,r.cap].map((v,i)=><td key={i}>{v<0?"Breach ":""}{money(v)}</td>)}</tr>)}</tbody></table></div>
 <p>This screen uses the imported balances independently of the illustrative ceilings in Bid sizing.</p>
 </>}
 {preview&&<><label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> I checked the source, units and balances. Attaching stores the figures in local history and exports.</label>
 <button disabled={!confirmed} onClick={()=>save(data)}>Attach exposure</button></>}
 {(message||error)&&<p role="alert">{message||error}</p>}
 </section>
}
