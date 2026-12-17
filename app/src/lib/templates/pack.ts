import {addFormulaVerification} from "./verify-formulas";
import {isMilestone,addendumUrl} from "../ingestion/milestone";
import {exposureView} from "../case/exposure";
import {reconcile,noteFor,ratioLine,addReconciliation} from "../case/reconcile";
import {ownership,addOwnership} from "../case/ownership";
import {isTonbo} from "../ingestion/terms";
import {anchorLines} from "../ingestion/evidence";
import { Packer } from "docx";
import { gate, metricsFor, type CaseState } from "../case/case";
import { riskChecklist } from "../case/risk-checklist";
import { scenarioSummary } from "../case/scenario";
import { marketSummary, tonboLines } from "../case/market-analysis";
import { buildIcNoteDocument } from "./ic-note";
import { buildIpoWorkingWorkbook } from "./ipo-working";
import { addScenarioSheet } from "./scenario-sheet";
export type Kind = "working"|"note"|"audit"|"exceptions";
const csv = (v:unknown) => {
  const t=String(v??"");
  return '"' + (/^\s*[=+@-]/.test(t)?"'":"") + t.replace(/"/g,'""') + '"';
};
function conflictsForExport(s:CaseState){
  return Object.entries(s.upload?.candidates??{}).flatMap(([key,c])=>{
    const field=s.fields.find(f=>f.key===key)?.record;
    return (c.alternatives??[]).map(r=>({key,...r,unit:field?.unit,source:s.sourceFile,
      resolved:!!s.exceptions.find(e=>e.id==="EXC-"+key)?.resolved,
      finalValue:field?.value,finalSource:field?.sourceFile,finalLocator:field?.pageOrSection}));
  });
}
export function exceptionsCsv(s:CaseState) {
  const rows:unknown[][]=[["Revision","ID","Kind","Field","Details","Status","Reviewer","Selected","Rationale","Timestamp","Evidence"]];
  const revision=s.audit.at(-1)?.hash;
  for(const e of s.exceptions){
    const r=e.resolution, f=s.fields.find(x=>"EXC-"+x.key===e.id)?.record;
    rows.push([revision,e.id,e.kind,e.relatedField,e.description,e.resolved?"resolved":"open",r?.reviewer,r?.selectedValue,r?.rationale,r?.timestamp,
      s.upload?.candidates[e.id.slice(4)]?.alternatives?.map(r=>s.sourceFile+" p."+r.page+" · "+r.period+" · "+r.value+" · "+r.quote).join(" | ") ||
      e.suggestion?.candidates.map(c=>c.url+" §"+c.section+" · "+c.retrievedAt).join(" | ") || (f?f.sourceFile+" "+f.pageOrSection:"")]);
  }
  for(const c of gate(s).checks) if(c.status!=="pass") rows.push([revision,c.rule,"policy",c.rule,c.threshold+" · "+(c.actualValue??"unknown"),c.status,"","","","",c.policyClause]);
  for(const m of metricsFor(s)) if(m.exceptionStatus!=="ok") rows.push([revision,m.metric,"unsupported_calculation",m.metric,m.exceptionStatus,"open","","","","",m.formula]);
  for(const key of ["anchors","valuation"] as const) if(!s.market?.[key] && !(key==="anchors" && s.anchorNotice) && !(key==="valuation" && (isTonbo(s)||isMilestone(s)) && (s.filing||s.scenario))) rows.push([revision,key,"missing_field",key,"Dated snapshot required","open"]);
  for(const r of reconcile(s))if(r.status!=="Match")rows.push([revision,r.name,"ratio_check",r.name,ratioLine(r),r.status,"","","","","RHP p."+r.page]);
  return "\uFEFF"+rows.map(r=>r.map(csv).join(",")).join("\r\n");
}
export function financialReview(s:CaseState){
  const lines:string[]=[];
  for(const [key,name] of [["revenue","Revenue from operations"],["pat","Profit after tax"]] as const){
    const record=(when:string)=>s.fields.find(f=>f.key===key+"_fy_"+when+"_mn")?.record;
    const a=record("prior"),b=record("latest");
    if(!a||!b||a.validationStatus!=="verified"||b.validationStatus!=="verified"||
      typeof a.value!=="number"||typeof b.value!=="number"||!a.period||!b.period||a.period===b.period||a.unit!==b.unit)continue;
    const delta=b.value-a.value;
    const change=a.value>0?(100*delta/a.value).toFixed(2)+"% change":"Percentage change omitted for a non-positive base";
    lines.push(name+" moved from ₹"+a.value+" million ("+a.period+") to ₹"+b.value+" million ("+b.period+"). "+change+". "+
      (a.value>=0&&b.value<0?"Review the shift to losses before relying on earnings multiples. ":"")+
      [a,b].map(r=>r.sourceFile+" "+r.pageOrSection).join(" / "));
  }
  return lines;
}
export async function renderPack(s:CaseState,kind:Kind){
  const g=gate(s), revision=s.audit.at(-1)?.hash.slice(0,12)??"initial";
  const approved=!!s.approval && g.canGenerate;
  const exposure=exposureView(s);
  const label=(s.upload?.simulation?"FICTIONAL_TRAINING_":"")+(isMilestone(s)?(s.fields.some(f=>f.record.sourceFile.startsWith("Basis of allotment, 14 Dec"))?"Milestone_POST_ALLOTMENT_":"Milestone_"):"")+(approved?"SIMULATED":"DRAFT")+"_"+revision;
  const encode=(str:string)=>new TextEncoder().encode(str);
  if(kind==="exceptions") return {name:"Exceptions_"+label+".csv",type:"text/csv;charset=utf-8",bytes:encode(exceptionsCsv(s))};
  if(kind==="audit") return {name:"Audit_"+label+".json",type:"application/json",bytes:encode(JSON.stringify({revision,chainIntact:g.chainBrokenAt===null,statementEvidence:s.upload?.statementEvidence,conflictingReadings:conflictsForExport(s),policy:s.policy,discovery:s.discovery,events:s.audit,checks:g.checks,reconciliation:reconcile(s)},null,2))};
  const ratios=reconcile(s);
  const holdings=ownership(s);
  const market=s.market?marketSummary(s.market):[];
  if(isMilestone(s))market.push("Ownership review · A share transfer changed the selling shareholder disclosures. Confirm against the addendum before using ownership figures. "+addendumUrl);
  if(holdings)market.push(holdings.text);
  const comparison=s.scenario??s.filing;
  if(comparison) market.push(...tonboLines(s,comparison));
  if(s.filing)market.push("Offer terms · ₹"+s.filing.floor+" to ₹"+s.filing.cap+" · "+s.filing.lot+" shares per lot · "+s.filing.name+" p."+s.filing.page);
  if(s.filing && s.scenario && (s.scenario.floor!==s.filing.floor || s.scenario.cap!==s.filing.cap || s.scenario.lot!==s.filing.lot))
    market.push("Scenario terms differ from the accepted filing. The financial analysis uses the accepted cap.");
  if(s.anchorNotice && s.filing)market.push("Anchor price is "+(s.anchorNotice.book.price===s.filing.cap?"at the cap":"within the accepted band")+".");
  if(s.anchorNotice) market.push(...anchorLines(s.anchorNotice));
  if(!s.market && !s.anchorNotice) market.push("Anchor assessment pending a reconciled allocation file.");
  if(!s.market && !market.some(t=>t.startsWith("Valuation"))) market.push("Valuation comparison pending same-period peer evidence.");
  if(s.anchorNotice && s.market && !s.market.anchors){
    const i=market.findIndex(l=>l.includes("No allocation snapshot"));
    if(i>=0)market.splice(i,1);
  }
  for(const e of [s.filing,s.anchorNotice])if(e)market.push(e.name+" · "+e.owner+" · "+e.asOf+" · "+e.method+" · "+(e.url??"local notice")+" · "+(e.method.includes("manually")?"Record":"PDF")+" SHA-256 "+e.hash);
  const base={issuerName:s.issuerName, referenceCase:s.sourceFile+" · "+label,generatedAt:new Date().toISOString(),
    fieldKeys:s.fields.map(f=>f.key), extractedFields:s.fields.map(f=>f.record),calculatedMetrics:metricsFor(s),complianceTests:g.checks};
  if(kind==="working"){
    const wb=await buildIpoWorkingWorkbook({...base,exceptions:s.exceptions});
    addReconciliation(wb,ratios,noteFor(s));
    const history=s.fields.filter(f=>f.key.startsWith("statement_"));
    if(history.length){
      const sheet=wb.addWorksheet("Financial history",{views:[{state:"frozen",ySplit:2}]});
      sheet.addRow(["INR million","Flagged amounts are unverified and excluded from calculations."]);
      sheet.addRow(["Metric","Year","Amount","Status","PDF","Pages","Original row"]).font={bold:true};
      [40,14,20,18,34,25,95].forEach((width,i)=>{sheet.getColumn(i+1).width=width});
      for(const f of history){
       const r=f.record;
       sheet.addRow([r.fieldName,r.period,r.value,r.validationStatus,r.sourceFile,r.pageOrSection,f.quote]);
      }
      sheet.autoFilter="A2:G2";
    }
    const conflicts=conflictsForExport(s);
    if(conflicts.length){
      const sheet=wb.addWorksheet("Conflicting readings",{views:[{state:"frozen",ySplit:1}]});
      sheet.addRow(["Field","PDF","Page","Period","Reading","Unit","Source text","Review","Final value","Final source","Locator"]).font={bold:true};
      [30,32,10,18,22,16,75,15,20,32,35].forEach((width,i)=>{sheet.getColumn(i+1).width=width});
      for(const r of conflicts){
        const row=sheet.addRow([r.key,r.source,r.page,r.period,r.value,r.unit,r.quote,r.resolved?"Resolved":"Open",r.finalValue,r.resolved?r.finalSource:null,r.resolved?r.finalLocator:null]);
        row.alignment={wrapText:true,vertical:"top"};
      }
      sheet.autoFilter="A1:K1";
    }
    if(exposure){
      const sheet=wb.addWorksheet("Internal exposure");
      for(let i=1;i<=6;i++)sheet.getColumn(i).width=23;
      sheet.addRow(["Frozen screen · INR",exposure.asOf,exposure.source]);
      sheet.addRow(["Higher cash",exposure.stress,"Independent of illustrative bid ceilings"]);
      sheet.addRow(["Category","Limit","Used","Left at floor","Left at cap","Peak utilisation"]).font={bold:true};
      for(const r of exposure.rows){
       const row=sheet.addRow([r.key,r.limit,r.used,r.floor,r.cap,r.total]);
       for(let i=2;i<=6;i++)row.getCell(i).numFmt='#,##0.00;[Red](#,##0.00)';
      }
    }
    if(exposure?.ownership){
      const h=exposure.ownership;
      const sheet=wb.getWorksheet("Internal exposure")!;
      sheet.addRow([]);
      sheet.addRow(["Share counts",exposure.asOf,h.source]);
      sheet.addRow(["Post-issue shares","Bank before","Floor shares","Cap shares","Free float shares"]);
      sheet.addRow([h.total,h.before,h.floor,h.cap,h.float]);
      sheet.addRow(["Bank < 1%",h.error??h.bank?.actual??"Pending"]);
      sheet.addRow(["Free float ≥ 10%",h.error??h.publicFloat?.actual??"Pending"]);
    }
    if(holdings)addOwnership(wb,holdings);
    if(s.scenario) addScenarioSheet(wb,s.scenario);
    if(s.anchorNotice){
      const a=wb.addWorksheet("Anchor allocations",{views:[{state:"frozen",ySplit:1}]});
      const book=s.anchorNotice.book, end=book.rows.length+1;
      a.addRow(["Allocation row","Shares","Weight","Price ₹","Cash ₹","PDF page"]).font={bold:true};
      [65,17,16,14,22,14].forEach((w,i)=>{a.getColumn(i+1).width=w;});
      a.getColumn(3).numFmt="0.00%";a.getColumn(5).numFmt="#,##0.00";
      book.rows.forEach((row,i)=>{
        const n=i+2;
        const line=a.addRow([row.name,row.shares,{formula:"IFERROR(B"+n+"/SUM($B$2:$B$"+end+"),0)",result:row.shares/book.totalShares},
          book.price,{formula:"B"+n+"*D"+n,result:row.shares*book.price},row.page]);
        line.height=42;line.alignment={wrapText:true};
      });
      a.addRow(["Total",{formula:"SUM(B2:B"+end+")",result:book.totalShares},{formula:"SUM(C2:C"+end+")",result:1},null,
        {formula:"SUM(E2:E"+end+")",result:book.totalShares*book.price}]).font={bold:true};
      a.addRow(["Shares vs disclosed total · zero expected",{formula:"B"+(end+1)+"-"+book.totalShares,result:0}]);
      a.addRow([s.anchorNotice.url??s.anchorNotice.name]);
    }
    const sheet=wb.addWorksheet("Market evidence");
    sheet.getColumn(1).width=110;
    sheet.addRow(["Market assessment · "+label]).font={bold:true};
    for(const line of market){const row=sheet.addRow([line]);row.alignment={wrapText:true};row.height=Math.max(40,18*Math.ceil(line.length/85));}
    addFormulaVerification(wb);
    return {name:"IPO_Working_"+label+".xlsx", type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes:new Uint8Array(await wb.xlsx.writeBuffer())};
  }
  const strengths:{text:string;sourceCitation:string}[]=[];
  if(g.checks[2]?.status==="pass"){
    const profits=["pat_fy_prior2_mn","pat_fy_prior_mn","pat_fy_latest_mn"].map(k=>s.fields.find(f=>f.key===k)!.record);
    strengths.push({text:"Positive restated profit in each of the three full years. "+profits.map(r=>r.period+" ₹"+r.value+" million").join(" · ")+".",
      sourceCitation:profits.map(r=>r.sourceFile+" "+r.pageOrSection).join(" / ")});
  }
  const profile=s.upload?.simulation?"Fictional issuer for workflow testing. No securities are offered.":isMilestone(s)?"Milestone Gears proposes a mixed offer. Only the fresh issue funds the company. Its stated uses include debt repayment, a new manufacturing facility and general corporate purposes (RHP PDF p.120). "+(label.includes("POST_ALLOTMENT")?"Post-allotment review using the 14 December notice.":s.fields.some(f=>["fresh_issue_shares","ofs_shares"].includes(f.key)&&f.record.value===null)?"The final share counts remain open.":"Share counts supplied during review."):isTonbo(s)?"Tonbo is an Indian defence electronics manufacturer. Its business involves government approvals and export licensing. Source: Tonbo_RHP.pdf, PDF p.34.":undefined;
  const issues=g.checks.filter(c=>c.status!=="pass");
  const actions=[
    ...issues.map(c=> (c.status==="fail"?"Resolve failed check":"Obtain supporting evidence")+" · "+c.rule+" · "+c.policyClause),
    ...s.exceptions.filter(e=>!e.resolved&&e.severity==="critical").map(e=>"Verify "+e.relatedField+" · "+e.description)
  ];
  const doc=buildIcNoteDocument({...base,trends:financialReview(s),actions,market,profile,comparisons:ratios.length?[noteFor(s),...ratios.map(ratioLine)]:[],scenario:s.scenario?scenarioSummary(s.scenario):undefined,
    reviewerName:approved?s.approval!.reviewer:null,recommendation:approved?s.approval!.recommendation:null,
    executiveSummary:s.exceptions.filter(e=>!e.resolved).length+" open field exceptions. "+g.reason+(exposure?" Internal exposure · "+exposure.source+" · "+exposure.asOf+". Screened higher cash of ₹"+exposure.stress.toLocaleString("en-IN")+" independently of illustrative bid ceilings.":""),
    strengths,risks:riskChecklist(s).filter(r=>r.triggered).map(r=>({text:r.text,sourceCitation:r.sourceCitation,potentialImpactCr:null}))});
  return {name:"IC_Note_"+label+".docx",type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",bytes:new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer())};
}
