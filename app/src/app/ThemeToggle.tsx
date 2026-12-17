"use client";
import {useRef} from "react";

export default function ThemeToggle(){
 const transitioning=useRef(false);
 return <button type="button" className="themeSwitch" aria-label="Toggle dark mode" title="Switch light or dark theme" onClick={event=>{
  if(transitioning.current)return;
  const root=document.documentElement;
  const next=root.dataset.theme==="dark"?"light":"dark";
  const apply=()=>{
   root.dataset.theme=next;
   try{localStorage.setItem("gatekeeper-theme",next)}catch{/* Private browsing */}
  };
  if(!document.startViewTransition||matchMedia("(prefers-reduced-motion: reduce)").matches){apply();return}
  const box=event.currentTarget.getBoundingClientRect();
  const x=box.left+box.width/2,y=box.top+box.height/2;
  const radius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  root.style.setProperty("--switch-x",x+"px");
  root.style.setProperty("--switch-y",y+"px");
  root.style.setProperty("--switch-radius",Math.ceil(radius)+2+"px");
  transitioning.current=true;
  const transition=document.startViewTransition(apply);
  transition.ready.catch(()=>{});
  transition.finished.finally(()=>{transitioning.current=false});
 }}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
   <path className="moon" d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>
   <g className="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/></g>
  </svg>
 </button>
}
