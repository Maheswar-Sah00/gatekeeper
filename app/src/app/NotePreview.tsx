"use client";
import {useRef,useState} from "react";

const word="http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function paragraphs(url:string){
  const [res,{default:JSZip}]=await Promise.all([fetch(url,{cache:"no-store"}),import("jszip")]);
  if(!res.ok)throw Error(String(res.status));
  const file=(await JSZip.loadAsync(await res.arrayBuffer())).file("word/document.xml");
  if(!file)throw Error();
  const xml=new DOMParser().parseFromString(await file.async("string"),"application/xml");
  if(xml.querySelector("parsererror"))throw Error();
  // Display Word text only. Never inject markup, images or relationships.
  const rows=Array.from(xml.getElementsByTagNameNS(word,"p")).map(p=>({
    text:Array.from(p.getElementsByTagNameNS(word,"t")).map(t=>t.textContent).join(""),
    heading:/^(Title|Heading)/.test(p.getElementsByTagNameNS(word,"pStyle")[0]?.getAttributeNS(word,"val")??"")
  })).filter(r=>r.text.trim());
  if(!rows.length)throw Error();
  return rows;
}

export default function NotePreview({url}:{url:string}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [rows,setRows]=useState<Awaited<ReturnType<typeof paragraphs>>>([]);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 async function open(){
   dialog.current?.showModal();
   if(busy)return;
   setBusy(true);setError("");setRows([]);
   try{setRows(await paragraphs(url))}
   catch(e){setError(e instanceof Error&&e.message==="409"?"This review changed. Refresh the case and try again.":"Preview unavailable. Close and retry or download the Word file.")}
   finally{setBusy(false)}
 }
 return <>
  <button className="issuerSwitch" aria-haspopup="dialog" onClick={open}>Preview IC note</button>
  <dialog ref={dialog} aria-label="IC note preview" style={{width:"min(90vw,760px)",padding:0,border:"1px solid #666",borderRadius:16,background:"Canvas",color:"CanvasText"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:16,borderBottom:"1px solid #8886"}}>
      <strong>IC note · Text preview</strong>
      {rows.length>0&&<button className="btn" onClick={()=>{
        const win=window.open("","_blank");
        if(!win){setError("Allow the print window and try again.");return}
        win.opener=null;
        win.document.title="Gatekeeper IC note";
        win.document.body.style.cssText="font:11pt/1.5 Arial;color:#111;margin:2em;overflow-wrap:anywhere";
        for(const row of rows){
          const node=win.document.createElement(row.heading?"h3":"p");
          node.textContent=row.text;
          win.document.body.appendChild(node);
        }
        win.focus();win.print();
      }}>Print / PDF</button>}
      <button className="btn" onClick={()=>dialog.current?.close()}>Close</button>
    </div>
    <div tabIndex={0} style={{padding:"0 22px",maxHeight:"68vh",overflow:"auto",overflowWrap:"anywhere",lineHeight:1.55}}>
      {busy&&<p role="status">Preparing Word preview…</p>}
      {error&&<p role="alert">{error}</p>}
      {rows.map(({text,heading},i)=><p key={i} style={{color:"inherit",fontSize:heading?19:15,fontWeight:heading?650:400}}>{text}</p>)}
    </div>
  </dialog>
 </>
}
