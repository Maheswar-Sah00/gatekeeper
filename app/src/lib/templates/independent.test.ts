import {it,expect} from "vitest";
import ExcelJS from "exceljs";
import {compareParity} from "./independent";
import {sampleCase} from "../case/sample-case";
import {financialReview} from "./pack";

it("rejects lost formulas and differences in independently recalculated values",()=>{
 const wb=new ExcelJS.Workbook(),cell=wb.addWorksheet("Working").getCell("A1");
 const check=()=>compareParity([{sheet:"Working",address:"A1",expected:9}],wb);
 cell.value={formula:"3*3",result:9};
 expect(check).not.toThrow();
 cell.value={formula:"3*3",result:8};
 expect(check).toThrow("Workbook withheld");
 cell.value=9;
 expect(check).toThrow("Workbook withheld");
});
it("includes only verified period comparisons and avoids growth on a loss base",()=>{
 const s=sampleCase();
 const field=s.fields[0]!;
 s.fields=["prior","latest"].map((when,i)=>({...field,key:"pat_fy_"+when+"_mn",record:{...field.record,value:i?10:-20,period:"FY"+(2024+i),validationStatus:"verified" as const}}));
 expect(financialReview(s)[0]).toContain("non-positive base");
 s.fields[1]!.record.validationStatus="flagged";
 expect(financialReview(s)).toEqual([]);
});
