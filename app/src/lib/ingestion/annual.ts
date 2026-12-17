// Read the issuer's summary, never an arbitrary loss row from a subsidiary note.
type Add=(key:string,page:number,quote:string,value:string|number,period:string)=>void;
const rows:[RegExp,string[]][]=[
 [/\brevenue from operations\b/i,["revenue_fy_latest_mn","revenue_fy_prior_mn"]],
 [/\b(?:restated )?(?:profit(?:\s*\/\s*\(?loss\)?)?|loss)(?: after tax)? for the (?:period\s*\/\s*)?year\b/i,["pat_fy_latest_mn","pat_fy_prior_mn","pat_fy_prior2_mn"]],
 [/\bnet w\s*orth\b/i,["net_worth_mn"]],
 [/\btotal borrowings\b/i,["total_borrowings_mn"]],
 [/\bEBITDA\b/,["ebitda_fy_latest_mn"]]
];
export function readAnnual(text:string,page:number,add:Add){
 const unit=text.match(/(?:₹|Rs\.?|INR)\s*(?:in\s+)?(million|crore|lakh)s?\b/i);
 if(!unit||unit.index!>850||/notes to (?:the )?restated|standalone (?:financial|statement)|segment information/i.test(text.slice(0,300)))return;
 const scale=({million:1,crore:10,lakh:0.1} as Record<string,number>)[unit[1]!.toLowerCase()]!;
 const start=text.indexOf("Particulars",unit.index);
 const head=text.slice(start>=0&&start<980?start:unit.index,1700)
 .split(/\b(?:equity share capital|total income|revenue from operations|(?:restated )?(?:profit|loss) for|net worth)\b/i)[0]!
 .replace(/\b20\s*(\d)\s*(\d)\b/g,"20$1$2").replace(/\s+,/g,",");
 const aligned=head.replace(/\bMarch 31,? (20\d\d) (20\d\d) (20\d\d)\b/gi,"March 31, $1 March 31, $2 March 31, $3");
 const dates=[...aligned.matchAll(/(march 31,?|31 march|fiscal|(?:june|september|december) \d{1,2},?|\d{1,2} (?:june|september|december))\s*(20\d\d)/gi)];
 const years=dates.slice(-3).map(m=>Number(m[2]));
 if(dates.length<3||dates.length>5||dates.slice(-3).some(m=>!/march|fiscal/i.test(m[1]!))||
 years[0]!==years[1]!+1||years[1]!==years[2]!+1)return;
 if(!/revenue from operations|equity share capital|total income|restated consolidated financial position|summary of (?:selected|restated)|other financial information/i.test(text))return;
 const stub=dates.length>3&&/months? (?:period )?ended/i.test(head)&&Number(dates[0]![2])===years[0]&&/june|september|december/i.test(dates[0]![1]!)?dates[0]![0]:null;
 for(const [pattern,keys] of rows){
  const label=text.match(pattern);
  if(!label||label.index!<unit.index!)continue;
  if(/(?:adjusted|margin|change in|comprehensive income\s*\/)\s*$/i.test(text.slice(0,label.index)))continue;
  const tail=text.slice(label.index!+label[0].length);
  const raw=tail.match(/^\s*(?:\(\s*[A-Z0-9]{1,2}\s*\)\s*)*(?:=\s*\([A-Z +\-]+\)\s*)?((?:\(?\s*-?\d+(?:\s*,\s*\d+)*\s*\.\s*\d(?:\s?\d)?\s*\)?\s*){3,6})/);
  if(!raw)continue;
  const nums=raw[1]!.replace(/\s*,\s*/g,",").replace(/\s*\.\s*/g,".").replace(/(\.\d) (\d)(?=\s|$|\))/g,"$1$2").replace(/\(\s+/g,"(").replace(/\s+\)/g,")").trim().split(/\s+/);
  if(nums.length!==dates.length||nums.some(n=>!/^(-?[\d,]+\.\d{2}|\([\d,]+\.\d{2}\))$/.test(n))||/^[\d,.%-]/.test(tail.slice(raw[0].length)))continue;
  const amounts=nums.map(n=>Number((Number(n.replaceAll(",","").replace("(","-").replace(")",""))*scale).toFixed(6)));
  const quote=(label[0]+raw[0]).trim();
  amounts.slice(-3).forEach((v,i)=>{if(keys[i])add(keys[i]!,page,quote,v,"FY"+years[i])});
  if(stub&&keys[0]==="pat_fy_latest_mn"){
   add("pat_stub_mn",page,quote,amounts[0]!,stub);
   const period=head.match(/(?:three|six|nine|3|6|9) months? (?:period )?ended (?:June|September|December) \d{1,2},?\s*20\d\d/i);
   if(period)add("stub_period",page,period[0],period[0],stub);
  }
 }
}
