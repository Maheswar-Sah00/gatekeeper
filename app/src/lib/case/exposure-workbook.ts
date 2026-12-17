import ExcelJS from "exceljs";
import JSZip from "jszip";
import {exposureSchema} from "./exposure";

const fields=[
 "Issuer","As of (YYYY-MM-DD)","Currency","Balance source and date",
 "Issuer limit","Issuer used","Annual limit","Annual used","Aggregate limit","Aggregate used","Group used",
 "Ownership source and page (optional)","Post-issue shares (optional)","Bank shares before bid (optional)","Free float shares (optional)"
];
export async function exposureWorkbook(issuer:string,date:string){
 const wb=new ExcelJS.Workbook();
 const sheet=wb.addWorksheet("Exposure");
 sheet.columns=[{width:41},{width:62}];
 sheet.addRow(["Internal exposure · INR","Enter confirmed values only"]);
 fields.forEach((field,i)=>{
  const row=sheet.addRow([field,[issuer,date,"INR"][i]??null]);
  const cell=row.getCell(2);
  cell.numFmt=i<4||i===11?"@":i<11?"#,##0.00":"#,##0";
  cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:i<3?"FFEAEAEA":"FFE6F4FF"}};
  row.height=20;
 });
 sheet.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
 sheet.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF202020"}};
 return new Uint8Array(await wb.xlsx.writeBuffer());
}

// Read only small, plain workbooks. Count actual inflated bytes before ExcelJS parses XML.
async function checkArchive(bytes:Uint8Array){
 const zip=await JSZip.loadAsync(bytes);
 const entries=Object.values(zip.files);
 if(entries.length>48||!zip.file("xl/worksheets/sheet1.xml"))throw Error("Use the single-sheet Excel template.");
 let total=0;
 for(const file of entries){
  if(file.dir)continue;
  if(!/\.(?:xml|rels)$/i.test(file.name)||/externalLinks|embeddings|connections|queryTables/i.test(file.name))throw Error("Remove macros and external data.");
  const xml=await new Promise<string>((resolve,reject)=>{
   // JSZip exposes entry streaming at runtime but omits it from JSZipObject.
   const entry=file as typeof file & {internalStream:(kind:"string")=>JSZip.JSZipStreamHelper<string>};
   const stream=entry.internalStream("string");
   let content="";
   stream.on("data",chunk=>{
    total+=chunk.length;
    if(total>1500000){stream.pause();reject(Error("Workbook expands beyond the template limit."));return}
    content+=chunk;
   }).on("end",()=>resolve(content)).on("error",reject).resume();
  });
  if(/<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']External|<(?:\w+:)?(?:f|mergeCell|hyperlink|definedName)\b/i.test(xml))
   throw Error("Use plain values without formulas, merged cells or links.");
 }
}
export async function parseExposureWorkbook(bytes:Uint8Array,issuer:string,date:string){
 if(bytes.length>256*1024)throw Error("Choose a template under 256 KB.");
 await checkArchive(bytes);
 const wb=new ExcelJS.Workbook();
 await wb.xlsx.load(new Uint8Array(bytes).buffer);
 const sheet=wb.getWorksheet("Exposure");
 if(!sheet||wb.worksheets.length!==1||sheet.state!=="visible"||sheet.columnCount>2||sheet.rowCount>fields.length+1)
  throw Error("Use the unchanged Exposure sheet layout.");
 const v=fields.map((field,i)=>{
  const row=sheet.getRow(i+2);
  if(row.hidden||row.getCell(1).value!==field)throw Error("Restore the template label at A"+(i+2)+".");
  const value=row.getCell(2).value;
  if(value==null||value===""){
   if(i>=11)return null;
   throw Error("Enter "+field+" in B"+(i+2)+". Leave unknown balances unsubmitted.");
  }
  if(typeof value!==(i<4||i===11?"string":"number"))throw Error("Check the format of "+field+" in B"+(i+2)+".");
  return value;
 });
 if(v[0]!==issuer||v[1]!==date)throw Error("Issuer or date does not match the saved bid.");
 const result=exposureSchema.safeParse({issuerName:v[0],asOf:v[1],currency:v[2],source:v[3],
  issuer:{limit:v[4],used:v[5]},annual:{limit:v[6],used:v[7]},exposure:{limit:v[8],used:v[9]},groupUsed:v[10],
  ownershipSource:v[11],postIssueShares:v[12],bankSharesBefore:v[13],freeFloatShares:v[14]});
 if(!result.success)throw Error(result.error.issues.map(i=>i.path.join(".")+" · "+i.message).join(", "));
 return result.data;
}
