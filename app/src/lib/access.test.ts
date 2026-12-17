import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {access} from "./access";
import {sensitivity} from "./case/scenario";
const key="a".repeat(44);
const token=Buffer.from("Alex:"+key).toString("base64");
const request=(origin="http://localhost")=>new Request("http://localhost/api/case",{headers:{authorization:"Basic "+token,origin}});
const config=(role:string)=>JSON.stringify([{name:"Alex",role,sha256:createHash("sha256").update(key).digest("hex")}]);
describe("Review access",()=>{
 it("fails closed on broken accounts and missing credentials",()=>{
  expect((access(request(),"read","") as Response).status).toBe(503);
  expect((access(new Request("http://localhost"),"read",config("viewer")) as Response).status).toBe(401);
 });
 it("keeps viewer and checker accounts out of upload routes",()=>{
  for(const role of ["checker","viewer"])expect((access(request(),"write",config(role)) as Response).status).toBe(403);
  expect(access(request(),"write",config("maker"))).toEqual({name:"Alex",role:"maker"});
  expect((access(request("https://elsewhere.example"),"case",config("maker")) as Response).status).toBe(403);
 });
});
it("compares partial fills at the same constrained whole lot size",()=>{
 const s=sensitivity({floor:10,cap:11.11,lot:10,mode:"budget",amount:2200,issuer:1111,annual:2500,group:1300,exposure:1400,source:"Example",asOf:"2025-01-01"});
 expect(s.common).toBe(10);
 expect(s.rows[0]).toEqual({percent:25,lots:2,shares:20,low:200,high:222.2});
 expect(s.rows.at(-1)?.high).toBe(1111);
});
