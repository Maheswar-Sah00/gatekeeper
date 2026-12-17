import ExcelJS from "exceljs";
import {execFile} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdtemp,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {promisify} from "node:util";

type Check={sheet:string;address:string;expected:unknown};
export function compareParity(checks:Check[],output:ExcelJS.Workbook){
  for(const {sheet,address,expected} of checks){
    const cell=output.getWorksheet(sheet)?.getCell(address);
    const actual=cell?.result;
    if(!cell?.formula || actual===undefined || (typeof expected==="number"
      ? typeof actual!=="number" || !Number.isFinite(actual) || Math.abs(actual-expected)>Math.max(1e-9,Math.abs(expected)*1e-13)
      : expected!==actual))throw Error("Workbook withheld. LibreOffice mismatch at "+sheet+"!"+address);
  }
}

// Server only. Recalculate disposable copies of generated workbooks.
export async function independentCheck(bytes:Uint8Array){
  const exe=process.env.GATEKEEPER_SOFFICE || [
    "C:/Program Files/LibreOffice/program/soffice.com","/usr/bin/soffice",
    "/Applications/LibreOffice.app/Contents/MacOS/soffice"
  ].find(p=>existsSync(p));
  if(!exe)return "unavailable";
  const dir=await mkdtemp(join(tmpdir(),"gk-calc-"));
  try{
    const copy=new ExcelJS.Workbook();
    await copy.xlsx.load(new Uint8Array(bytes).buffer);
    const checks:Check[]=[];
    copy.eachSheet(sheet=>sheet.eachRow(row=>row.eachCell(cell=>{
      if(!cell.formula)return;
      checks.push({sheet:sheet.name,address:cell.address,expected:cell.result});
      cell.value={formula:cell.formula};
    })));
    if(!checks.length)return "no-formulas";
    copy.calcProperties.fullCalcOnLoad=true;
    const input=join(dir,"review.xlsx"),out=join(dir,"out");
    await mkdir(out);
    await copy.xlsx.writeFile(input);
    await promisify(execFile)(exe,["-env:UserInstallation="+pathToFileURL(join(dir,"profile")).href,
      "--headless","--norestore","--convert-to","xlsx","--outdir",out,input],{timeout:45000,windowsHide:true});
    const result=new ExcelJS.Workbook();
    await result.xlsx.readFile(join(out,"review.xlsx"));
    compareParity(checks,result);
    return "matched-"+checks.length;
  }catch(error){
    if(error instanceof Error&&error.message.startsWith("Workbook withheld"))throw error;
    throw Error("Independent check unavailable");
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:3})}
}
