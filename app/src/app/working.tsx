"use client";
import { publishedTerms } from "@/lib/ingestion/terms";
import { anchorLines } from "@/lib/ingestion/evidence";
import { useState } from "react";
import type {CaseState} from "@/lib/case/case";
import {compare, sensitivity, limits, scenarioSchema, type Scenario} from "@/lib/case/scenario";
import {marketSummary,marketSchema,sampleMarket,tonboLines,type Market} from "@/lib/case/market-analysis";

const fmt=(n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:2});
const example:Scenario={floor:665,cap:700,lot:21,mode:"budget",amount:70000000,issuer:72000000,annual:200000000,exposure:180000000,group:100000000,source:"Illustrative values only",asOf:"2026-10-14"};
function Lines({items}:{items:string[]}){return <div className="lineList">{items.map((t,i)=><p key={i}>{t}</p>)}</div>}
type Props={s:CaseState;error?:string;save:(x:unknown)=>void};
export function Working({s,error,save}:Props){
  const band=(key:string)=>s.fields.find(f=>f.key===key && f.record.validationStatus==="verified")?.record;
  const low=band("price_band_low"),high=band("price_band_high");
  const reference=s.filing??publishedTerms(s);
  const initial=reference?{...example,floor:reference.floor,cap:reference.cap,lot:reference.lot,asOf:reference.asOf,source:reference.name+" p.1 · illustrative budget and limits"}:s.upload?{...example,floor:0,cap:0,lot:0,asOf:"",source:""}:example;
  const terms=low?.value && high?.value ? {...initial, floor:Number(low.value),cap:Number(high.value),lot:s.filing?.lot??initial.lot,source:s.filing?s.filing.name.slice(0,95)+" p."+s.filing.page+" · illustrative limits":"Case bands · "+high.sourceFile.slice(0,100)+" · illustrative limits and lot size"} : initial;
  const [x,set]=useState<Scenario>(s.scenario??terms);
  const parsed=scenarioSchema.safeParse(x);
  const r=parsed.success?compare(x):null;
  const field=(k:keyof Scenario,label:string,type="number")=><label key={k}>{label}
    <input type={type} min={type==="number"?0:undefined} step={type==="number"?"any":undefined}
      value={Number.isNaN(x[k])?"":x[k]} onChange={e=>set({...x,[k]:type==="number"?e.target.valueAsNumber:e.target.value})}/></label>;
  const stress=parsed.success?sensitivity(parsed.data):null;
  const matches=JSON.stringify(s.scenario)===JSON.stringify(x);
  return <div className="desk">
    <h2>Bid comparison</h2>
    <p>What-if only · Full allotment assumed. Unsourced terms and initial limits are illustrative. Enter remaining limits in rupees after existing positions and reservations.</p>
    {low?.value && high?.value ? <p>Case evidence · ₹{low.value} to ₹{high.value}. {x.floor!==Number(low.value)||x.cap!==Number(high.value)||(s.filing&&x.lot!==s.filing.lot)?"Scenario differs from the case. Original figures retained.":"Scenario uses both case prices."}</p>:<p>Price band needs review. This comparison stays separate from the filing.</p>}
    <div className="inputs">{field("floor","Floor ₹")}{field("cap","Cap ₹")}{field("lot","Shares per lot")}
    <label>Hold constant<select value={x.mode} onChange={e=>set({...x,mode:e.target.value as Scenario["mode"],amount:e.target.value==="lots"?r?.floor.lots??1:r?.cap.cash??70000000})}>
    <option value="budget">Budget</option><option value="lots">Lots</option></select></label>
    {field("amount",x.mode==="lots"?"Number of lots":"Budget ₹")}</div>
    <h3 className="sub">Available headroom · ₹</h3>
    <div className="inputs">{limits.map(([k,l])=>field(k,l))}</div>
    <div className="inputs">{field("source","Source and page / assumptions","text")}{field("asOf","As of","date")}</div>
    {r?<><div className="bidRows" aria-live="polite">
      {([["Floor",r.floor],["Cap",r.cap]] as const).map(([label,b])=><div key={label}>
        <small>{label} · ₹{fmt(b.price)}</small><strong>₹{fmt(b.cash)}</strong>
        <p>{fmt(b.lots)} lots · {fmt(b.shares)} shares</p>
        <b className={b.balance<0||!b.lots?"over":""}>{!b.lots?"Below one lot":"₹"+fmt(Math.abs(b.balance))+(b.balance<0?" excess":" left")}</b>
        <div className="measure" aria-hidden><i className={b.balance<0?"fail":"pass"} style={{width:100*Math.min(1,b.lots/Math.max(1,b.maxLots))+"%"}}/></div>
        <p>{b.binding} binds at {fmt(b.maxLots)} lots</p>
        {b.residual!==null&&<p>Unused budget ₹{fmt(b.residual)}</p>}
      </div>)}
    </div><p>Cap minus floor · {fmt(r.cap.shares-r.floor.shares)} shares · ₹{fmt(r.cap.cash-r.floor.cash)} cash</p>
    {stress&&<details className="stress">
      <summary>Partial allotment · {fmt(stress.common)} lots fit both prices and all entered limits</summary>
      <p>Illustrative fills rounded down to whole lots. This uses your assumptions only. The full bid must still meet policy.</p>
      {stress.common>0?<><table className="facts"><thead><tr><th>Fill</th><th>Lots</th><th>Floor ₹</th><th>Cap ₹</th></tr></thead>
        <tbody>{stress.rows.map(row=><tr key={row.percent}><td>{row.percent}%</td><td>{fmt(row.lots)}</td><td>{fmt(row.low)}</td><td>{fmt(row.high)}</td></tr>)}</tbody></table>
        {(r.floor.balance<0||r.cap.balance<0)&&<button className="btn" onClick={()=>set({...x,mode:"lots",amount:stress.common})}>Use {fmt(stress.common)} lots</button>}
      </>:<p>No full lot fits. Review the budget and the {r.cap.binding} limit.</p>}
    </details>}
    <button className="btn" disabled={matches} onClick={()=>save(x)}>{matches?"Saved in draft":"Save comparison"}</button>
    <p>Saving adds this scenario to Excel and Word. It does not change verified facts or grant policy clearance.</p>
    <Lines items={tonboLines(s,x)}/></>:<p className="err">{parsed.success?"":parsed.error.issues[0]?.message}</p>}
    {error&&<p className="err">{error}</p>}
  </div>;
}

export function MarketPanel({s,error,save}:Props){
  const [preview,set]=useState<Market|undefined>();
  const [problem,fail]=useState("");
  const current=preview??s.market;
  async function load(file:File){
    set(undefined);fail("");
    try{
      if(file.size>1000000) throw Error("Use a JSON snapshot under 1 MB.");
      const result=marketSchema.safeParse(JSON.parse(await file.text()));
      if(!result.success) throw Error(result.error.issues.slice(0,3).map(e=>e.path.join(".")+" "+e.message).join(" · "));
      if(result.data.issuerName.trim().toLowerCase()!==s.issuerName.trim().toLowerCase()) throw Error("Issuer does not match this case.");
      set(result.data);
    }catch(e){fail(String(e));}
  }
  return <div className="desk"><h2>Market evidence</h2>{s.anchorNotice&&<Lines items={anchorLines(s.anchorNotice)}/>}
    <p>Import dated JSON from an approved source. Include one row per investor, the disclosed total, and consistent period and EPS definitions for peers. A saved snapshot replaces the previous snapshot.</p>
    <a href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(sampleMarket,null,2))} download="market-example.json">Download example JSON</a>
    <div className="inputs"><label>Market snapshot<input type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f) void load(f);e.target.value="";}}/></label></div>
    <button className="btn" onClick={()=>{fail("");set(sampleMarket)}}>Preview example</button>
    {preview&&<button className="btn" onClick={()=>set(undefined)}>Close preview</button>}
    {problem&&<p className="err">{problem}</p>}
    {current?<><h3 className="sub">{current.synthetic?"Synthetic example · excluded from exports":preview?"Preview · verify sources before saving":"Saved snapshot"}</h3>
      <Lines items={marketSummary(current)}/>
      {current.valuation&&current.valuation.epsRs>0&&s.scenario&&<div className="lineList">
       <p>Bid P/E using {current.valuation.period} {current.valuation.basis} EPS of ₹{fmt(current.valuation.epsRs)} · {current.valuation.scope}</p>
       <p>Floor {(s.scenario.floor/current.valuation.epsRs).toFixed(2)}× · Cap {(s.scenario.cap/current.valuation.epsRs).toFixed(2)}×</p>
       <p>Scenario dated {s.scenario.asOf} · Market data as of {current.asOf.slice(0,10)}. Check date alignment before relying on the comparison.</p>
      </div>}
      {preview&&!preview.synthetic&&JSON.stringify(s.market)!==JSON.stringify(preview)&&<button className="btn" onClick={()=>save(preview)}>Save snapshot</button>}
    </>:<p>No additional JSON snapshot attached.</p>}
    {error&&<p className="err">{error}</p>}
    <Lines items={s.scenario||s.filing?tonboLines(s,(s.scenario??s.filing)!):[]}/>
  </div>;
}
