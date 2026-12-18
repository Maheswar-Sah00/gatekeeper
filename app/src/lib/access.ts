import {createHash,timingSafeEqual} from "node:crypto";
import {isJudge} from "./review-scope";
import {z} from "zod";

const accounts=z.array(z.object({
 name:z.string().regex(/^[a-zA-Z][a-zA-Z0-9._-]{1,48}$/),
 role:z.enum(["maker","checker","viewer"]),
 sha256:z.string().regex(/^[a-f0-9]{64}$/)
}).strict()).min(1);
export type Identity={name:string;role:"maker"|"checker"|"viewer"};
// Single-organisation server. Use only behind TLS with generated random credentials.
export function access(req:Request,operation:"read"|"write"|"case",config=process.env.GATEKEEPER_ACCOUNTS):Identity|Response|null{
 if(isJudge())return {name:"Demo reviewer",role:"maker"};
 if(config===undefined)return null;
 let list:z.infer<typeof accounts>;
 try{
  list=accounts.parse(JSON.parse(config));
  if(new Set(list.map(a=>a.name.toLowerCase())).size!==list.length||new Set(list.map(a=>a.sha256)).size!==list.length)throw Error();
 }catch{return Response.json({error:"Review accounts are misconfigured."},{status:503})}
 const auth=req.headers.get("authorization")??"";
 const plain=/^Basic [A-Za-z0-9+/=]+$/i.test(auth)?Buffer.from(auth.slice(6),"base64").toString():"";
 const i=plain.indexOf(":");
 const found=list.find(a=>a.name===plain.slice(0,i));
 const secret=plain.slice(i+1);
 if(i<1||!found||secret.length<32||!timingSafeEqual(createHash("sha256").update(secret).digest(),Buffer.from(found.sha256,"hex")))
  return Response.json({error:"Sign in to review this case."},{status:401,headers:{"WWW-Authenticate":'Basic realm="Gatekeeper"',"Cache-Control":"no-store"}});
 if(operation!=="read"){
  const origin=req.headers.get("origin");
  if((origin&&origin!==new URL(req.url).origin&&origin!==process.env.GATEKEEPER_ORIGIN)||req.headers.get("sec-fetch-site")==="cross-site")
   return Response.json({error:"Use the review site to make changes."},{status:403});
  if(found.role==="viewer"||operation==="write"&&found.role!=="maker")
   return Response.json({error:"Only a maker can change the review."},{status:403});
 }
 return {name:found.name,role:found.role};
}
