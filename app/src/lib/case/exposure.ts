import {z} from "zod";
import {compare} from "./scenario";
import type {CaseState} from "./case";

const amount=z.number().finite().nonnegative().max(1e12).refine(v=>Number.isSafeInteger(Math.round(v*100))&&Math.round(v*100)/100===v,"Use rupees with up to two decimals");
const balance=z.object({limit:amount,used:amount}).strict();
const shares=z.number().int().min(0).max(1e12);
export const exposureSchema=z.object({
 issuerName:z.string().trim().min(2).max(200),asOf:z.string().date(),
 source:z.string().trim().min(8).max(240),currency:z.literal("INR"),
 issuer:balance,annual:balance,exposure:balance,groupUsed:amount,
 ownershipSource:z.string().trim().max(240).nullish(),
 postIssueShares:shares.positive().nullish(),bankSharesBefore:shares.nullish(),freeFloatShares:shares.nullish()
}).strict().superRefine((x,ctx)=>{
 if(x.bankSharesBefore==null&&x.freeFloatShares==null&&x.postIssueShares==null)return;
 if(!x.ownershipSource||x.ownershipSource.length<8)ctx.addIssue({code:"custom",path:["ownershipSource"],message:"Cite the dated ownership document and page."});
 if(x.postIssueShares!=null&&Math.max(x.bankSharesBefore??0,x.freeFloatShares??0)>x.postIssueShares)
  ctx.addIssue({code:"custom",path:["postIssueShares"],message:"Share counts exceed issued capital."});
});
export type Snapshot=z.infer<typeof exposureSchema>;
export const keys=["issuer","annual","exposure","group"] as const;
export function exposureView(s:CaseState){
 const x=s.exposureSnapshot,b=s.scenario;
 if(!x||!b||x.asOf!==b.asOf||x.issuerName!==s.issuerName)return;
 const {floor,cap}=compare(b);
 const stress=Math.max(floor.cash,cap.cash);
 const rows=keys.map(k=>{
  const {limit,used}=k==="group"?{limit:500000000,used:x.groupUsed}:x[k];
  const available=Math.round(limit*100)-Math.round(used*100);
  const after=(cost:number)=>(available-Math.round(cost*100))/100;
  return {key:k,limit,used,available:available/100,floor:after(floor.cash),cap:after(cap.cash),
   total:(Math.round(used*100)+Math.round(stress*100))/100};
 });
 return {rows,stress,source:x.source,asOf:x.asOf,ownership:ownershipScreen(s,x,floor.shares,cap.shares)};
}
export function snapshotForm(s:CaseState){
 const blank={limit:null,used:null};
 return {issuerName:s.issuerName,asOf:s.scenario?.asOf??"",currency:"INR",source:"",issuer:blank,annual:blank,exposure:blank,groupUsed:null,
  ownershipSource:null,postIssueShares:null,bankSharesBefore:null,freeFloatShares:null};
}

function ownershipScreen(s:CaseState,x:Snapshot,floor:number,cap:number){
 if(x.bankSharesBefore==null&&x.freeFloatShares==null)return;
 const total=x.postIssueShares;
 const before=x.bankSharesBefore;
 const float=x.freeFloatShares;
 const read=(key:string)=>s.fields.find(f=>f.key===key&&f.record.validationStatus==="verified")?.record.value;
 const pre=read("pre_issue_shares"),fresh=read("fresh_issue_shares"),post=read("post_issue_shares");
 const error=!total?"Enter total post-issue shares to screen ownership.":
  (typeof pre==="number"&&/^(?:pure )?(ofs|offer for sale)( only)?$/i.test(String(read("issue_type")))&&total!==pre)||(typeof post==="number"&&total!==post)||(typeof pre==="number"&&(total<pre||(typeof fresh==="number"&&total!==pre+fresh)||(before??0)>pre))?
   "Ownership inputs disagree with the verified capital structure.":
   Math.max(floor,cap)+(before??0)>total?"Proposed allotment exceeds issued capital.":undefined;
 const describe=(held:number,n:number)=>held.toLocaleString("en-IN")+" / "+n.toLocaleString("en-IN")+" ("+(100*held/n).toFixed(8)+"%)";
 const peak=before==null?null:before+Math.max(floor,cap);
 // Integer comparisons are exact under the schema's 10^12 share ceiling.
 const bank=total&&!error&&peak!=null?{pass:peak*100<total,actual:describe(peak,total)}:null;
 const publicFloat=total&&!error&&float!=null?{pass:float*10>=total,actual:describe(float,total)}:null;
 return {total,before,float,source:x.ownershipSource,floor,cap,error,bank,publicFloat};
}
