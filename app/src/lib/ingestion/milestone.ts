import type {CaseState} from "../case/case";
export const milestoneHash="ba640db1dd8af8f2dc368fb75d9963a16fc300aca2109e19df62a75ef4796285";
export const milestoneFile="Milestone_RHP.pdf";
export const milestoneUrl="https://milestonegroup.co.in/wp-content/uploads/2026/12/Aradhna-RHP-Filing-Version-Signed.pdf";
export const addendumUrl="https://www.axiscapital.co.in/contents/MIlestone%20Gears%20Limited-Addendum%20to%20RHP-1796364648.pdf";
export function isMilestone(s:CaseState){
 return !s.isSample && s.issuerName==="Milestone Gears Limited" && s.sourceFile===milestoneFile && !!s.audit[0]?.action.includes(milestoneHash);
}
