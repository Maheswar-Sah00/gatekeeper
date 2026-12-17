import type ExcelJS from "exceljs";
// Only evaluate generated Gatekeeper workbooks. Never evaluate uploaded formula text.
type Ref={sheet?:string;row:number;col:number};
type Range={sheet?:string;from:Ref;to:Ref};
type Scalar=number|string|boolean|null;
type Parser={parse:(expression:string,position:Ref)=>unknown};
const ParserEngine=require("fast-formula-parser") as new(options:{
 functions:Record<string,(range:{value:number[][]})=>number>;
 onCell:(ref:Ref)=>Scalar;onRange:(ref:Range)=>Scalar[][]
})=>Parser;
export type FormulaCheck={sheet:string;cell:string;formula:string;expected:unknown;actual:Scalar;passed:boolean};
export function verifyFormulas(book:ExcelJS.Workbook):FormulaCheck[]{
 const results:FormulaCheck[]=[];
 const active=new Set<string>(),memo=new Map<string,Scalar>();
 function get(ref:Ref,parent:string):Scalar{
  const sheet=book.getWorksheet(ref.sheet??parent);
  if(!sheet||ref.row<1||ref.col<1||ref.row>sheet.rowCount||ref.col>sheet.columnCount)throw Error("Invalid formula reference");
  const cell=sheet.getCell(ref.row,ref.col);
  if(cell.formula)return calculate(sheet,cell);
  const value=cell.value;
  if(value===null||typeof value==="number"||typeof value==="string"||typeof value==="boolean")return value;
  throw Error("Unsupported operand "+cell.address);
 }
 const stack:string[]=[];
 const engines:Parser[]=[];
 const engine=()=>new ParserEngine({
  functions:{
   MIN:({value})=>Math.min(...[value].flat(2)),
   MAX:({value})=>Math.max(...[value].flat(2))
  },
  onCell:ref=>get(ref,stack.at(-1)!),
  onRange:({sheet,from,to})=>{
   if((to.row-from.row+1)*(to.col-from.col+1)>100000)throw Error("Unsupported range");
   const rows:Scalar[][]=[];
   for(let row=from.row;row<=to.row;row++){
    const values:Scalar[]=[];
    for(let col=from.col;col<=to.col;col++)values.push(get({sheet:sheet??from.sheet,row,col},stack.at(-1)!));
    rows.push(values);
   }
   return rows;
  }
 });
 function calculate(sheet:ExcelJS.Worksheet,cell:ExcelJS.Cell):Scalar{
  const key=sheet.name+"!"+cell.address;
  if(memo.has(key))return memo.get(key)!;
  if(active.has(key))throw Error("Circular reference at "+key);
  active.add(key);stack.push(sheet.name);
  const formula=cell.formula;
  const expected=cell.result;
  try{
   // A cell can depend on a formula in another sheet. Isolate nested parser state.
   const parser=engines[stack.length]??=engine();
   const computed=parser.parse(formula,{sheet:sheet.name,row:Number(cell.row),col:Number(cell.col)});
   const actual:Scalar=typeof computed==="number"||typeof computed==="string"||typeof computed==="boolean"?computed:null;
   const passed=typeof expected==="number"&&typeof actual==="number"
    ?Number.isFinite(actual)&&Math.abs(actual-expected)<=Math.max(1e-9,Math.abs(expected)*Number.EPSILON*16)
    :actual!==null&&actual===expected;
   results.push({sheet:sheet.name,cell:cell.address,formula,expected,actual,passed});
   memo.set(key,actual);
   return actual;
  }catch(e){throw Error("Formula check failed at "+key+" · "+(e instanceof Error?e.message:String(e)))}
  finally{active.delete(key);stack.pop()}
 }
 book.eachSheet(sheet=>sheet.eachRow(row=>row.eachCell(cell=>{if(cell.formula)calculate(sheet,cell)})));
 return results;
}
export function addFormulaVerification(book:ExcelJS.Workbook){
 const checks=verifyFormulas(book);
 const failures=checks.filter(c=>!c.passed);
 if(failures.length)throw Error("Workbook withheld. Formula mismatch "+JSON.stringify(failures.slice(0,3)));
 const sheet=book.addWorksheet("Formula verification",{views:[{state:"frozen",ySplit:3}]});
 sheet.addRow(["Export snapshot",checks.length?checks.length+" of "+checks.length+" matched":"No live formulas to verify"]);
 sheet.addRow(["Local recalculation","fast-formula-parser 1.0.19 · edits after export are outside this check"]);
 sheet.addRow(["Worksheet","Cell","Expected","Recalculated","Result","Expression"]).font={bold:true};
 for(const c of checks)sheet.addRow([c.sheet,c.cell,c.expected,c.actual,"Match",c.formula]);
 [28,14,24,24,14,88].forEach((w,i)=>{sheet.getColumn(i+1).width=w});
 sheet.autoFilter="A3:F3";
}
