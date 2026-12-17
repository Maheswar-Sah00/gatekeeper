import sources from "./milestone-sources.json";
import {isMilestone,addendumUrl} from "./milestone";
import {resolveException,type CaseState} from "../case/case";

const {final}=sources;
export function allotmentFacts(s:CaseState){
 if(!isMilestone(s))throw Error("Wrong issuer for allotment");
 const pre=s.fields.find(f=>f.key==="pre_issue_shares")?.record.value;
 const group=s.fields.find(f=>f.key==="promoter_holding_pre_pct")?.quote?.match(/Group 6 ([\d,]+)/)?.[1];
 if(pre!==90000000||!group)throw Error("Check RHP capital structure");
 const before=Number(group.replaceAll(",",""));
 const held=before-final.transfer-final.groupSold, total=pre+final.fresh;
 if(!(held>0&&held<total))throw Error("Invalid promoter balance");
 const pct=Number((held/total*100).toFixed(2));
 const fmt=(v:number)=>v.toLocaleString("en-IN");
 const calculation="("+fmt(before)+" − "+fmt(final.transfer)+" transfer − "+fmt(final.groupSold)+" group sales) / ("+fmt(pre)+" + "+fmt(final.fresh)+") = "+fmt(held)+" / "+fmt(total)+" = "+pct+"%";
 return {...final,held,total,pct,calculation};
}

// Retrospective export only. Keep the bid-date case and its approvals isolated.
export function replayAllotment(s:CaseState,actor:string,now=new Date().toISOString()){
 const a=allotmentFacts(s);
 const source="Basis of allotment, 14 Dec 2026 p.1 "+a.url;
 const reason="Post-allotment replay only. "+a.paragraph;

 if(new Date().toISOString().slice(0,10)<a.date)throw Error("Future allotment");
 let post=resolveException(s,"EXC-fresh_issue_shares",actor,String(a.fresh),reason,now,source);
 post=resolveException(post,"EXC-ofs_shares",actor,String(a.ofs),reason,now,source);
 return resolveException(post,"EXC-promoter_holding_post_pct",actor,String(a.pct),
  "Derived at allotment, assuming no further transfers. "+a.calculation,now,
  "RHP pp.81,116 + addendum p.1 "+addendumUrl+" + "+source);
}
