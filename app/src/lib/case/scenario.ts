import { z } from "zod";
const money = z.number().finite().nonnegative().max(1e12).refine(x => Math.abs(x * 100 - Math.round(x * 100)) < 0.001, "Use at most two decimals.");
export const scenarioSchema = z.object({
  floor: money, cap: money, lot: z.number().int().positive().max(1e7),
  mode: z.enum(["budget","lots"]), amount: money,
  issuer: money, annual: money, exposure: money, group: money,
  source: z.string().trim().min(3).max(240), asOf: z.string().date(),
}).superRefine((x,ctx) => {
  const issue = (message:string) => ctx.addIssue({code:"custom",message});
  if (x.floor <= 0 || x.cap < x.floor || x.cap > 1e6) issue("Enter a positive floor and a cap at least as high as the floor.");
  if (!x.amount || (x.mode === "lots" && !Number.isInteger(x.amount))) issue("Enter a positive budget or a whole number of lots.");
  if (x.mode === "lots" && x.amount*x.lot*x.cap > 1e12) issue("Scenario exceeds the supported cash range.");
  if (x.asOf > new Date().toISOString().slice(0,10)) issue("Use a dated source available by today.");
});
export type Scenario = z.infer<typeof scenarioSchema>;
export const limits = [["issuer","Issuer"],["annual","Annual"],["exposure","Exposure"],["group","Industry / group"]] as const;
export function compare(input:Scenario) {
  const x = scenarioSchema.parse(input);
  const paise = (n:number) => Math.round(n*100);
  const minimum = Math.min(...limits.map(([k])=>paise(x[k])));
  const binding = limits.filter(([k])=>paise(x[k])===minimum).map(([,label])=>label).join(" + ");
  const at = (price:number) => {
    const cost = paise(price)*x.lot;
    const lots = x.mode==="lots" ? x.amount : Math.floor(paise(x.amount)/cost);
    const cash = lots*cost;
    return {price,lots,shares:lots*x.lot,cash:cash/100, maxLots:Math.floor(minimum/cost),
      balance:(minimum-cash)/100, binding, residual:x.mode==="budget"?(paise(x.amount)-cash)/100:null};
  };
  return {floor:at(x.floor),cap:at(x.cap)};
}
// Illustrative whole-lot fills. No prediction of actual allotment.
export function sensitivity(input:Scenario){
  const {cap,floor}=compare(input);
  const common=Math.min(floor.lots,cap.lots,floor.maxLots,cap.maxLots);
  return {common,rows:[25,50,75,100].map(percent=>{
    const lots=Math.floor(common*percent/100);
    const shares=lots*input.lot;
    return {percent,lots,shares,low:shares*Math.round(input.floor*100)/100,high:shares*Math.round(input.cap*100)/100};
  })};
}
export function scenarioSummary(x:Scenario){
  const {floor,cap} = compare(x);
  const fmt = (n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:2});
  return "What-if only · "+x.source+" · "+x.asOf+" · "+x.lot+" shares per lot. "+
    [floor,cap].map(r=>"₹"+fmt(r.price)+" → "+fmt(r.lots)+" lots, ₹"+fmt(r.cash)+" cash").join(" / ")+
    ". Tightest ceiling: "+cap.binding+". At cap: "+(cap.lots===0?"below one lot": "₹"+fmt(Math.abs(cap.balance))+(cap.balance<0?" excess":" remaining"))+".";
}
