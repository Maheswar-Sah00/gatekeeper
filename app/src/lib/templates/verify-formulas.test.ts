import {expect,it} from "vitest";
import ExcelJS from "exceljs";
import {verifyFormulas,addFormulaVerification} from "./verify-formulas";
function make(){
 const book=new ExcelJS.Workbook();
 const a=book.addWorksheet("Inputs");
 const b=book.addWorksheet("Working");
 a.addRow([100,50]);
 b.getCell("B1").value={formula:"'Inputs'!A1/'Inputs'!B1",result:2};
 b.getCell("A1").value={formula:"B1*10",result:20};
 return book;
}
it("recalculates forward dependencies without trusting cached numbers",()=>{
 const book=make();
 expect(verifyFormulas(book).map(r=>r.passed)).toEqual([true,true]);
 book.getWorksheet("Inputs")!.getCell("B1").value=25;
 expect(verifyFormulas(book).map(r=>r.passed)).toEqual([false,false]);
 expect(()=>addFormulaVerification(book)).toThrow(/withheld/);
});
it("withholds tampered expressions and detects cycles",()=>{
 const book=make();
 const b=book.getWorksheet("Working")!;
 b.getCell("B1").value={formula:"1+2",result:2};
 expect(()=>addFormulaVerification(book)).toThrow();
 b.getCell("B1").value={formula:"A1+2",result:2};
 expect(()=>addFormulaVerification(book)).toThrow();
});
it("never reports success for an empty formula set",()=>{
 const book=new ExcelJS.Workbook();
 addFormulaVerification(book);
 expect(book.getWorksheet("Formula verification")!.getCell("B1").value).toContain("No live formulas");
});
