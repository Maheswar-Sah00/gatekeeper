import {NextResponse,type NextRequest} from "next/server";
export function middleware(req:NextRequest){
 if(process.env.GATEKEEPER_JUDGES!=="1")return NextResponse.next();
 const home=req.nextUrl.pathname==="/"&&!req.nextUrl.search;
 const response=home?NextResponse.redirect(new URL("/inbox",process.env.GATEKEEPER_ORIGIN||req.url)):NextResponse.next();
 if(!/^[a-f0-9]{64}$/.test(req.cookies.get("gk_demo")?.value??"")){
  const sid=(crypto.randomUUID()+crypto.randomUUID()).replaceAll("-","");
  response.cookies.set("gk_demo",sid,{httpOnly:true,sameSite:"lax",secure:process.env.GATEKEEPER_ORIGIN?.startsWith("https://"),path:"/",maxAge:86400});
 }
 response.headers.set("Cache-Control","private, no-store");
 return response;
}
export const config={matcher:["/","/inbox"]};
