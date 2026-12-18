import {afterEach,expect,it,vi} from "vitest";
import {scoped,isJudge,reviewRoot} from "./review-scope";
import {access} from "./access";

afterEach(()=>vi.unstubAllEnvs());
it("isolates concurrent guest reviews including asynchronous storage reads",async()=>{
 vi.stubEnv("GATEKEEPER_JUDGES","1");
 const handler=scoped(async req=>{
  await new Promise(resolve=>setTimeout(resolve,1));
  return Response.json({root:reviewRoot(),role:access(req,"read"),demo:isJudge()});
 });
 const requests=["a","b"].map(c=>new Request("https://demo.test/api/case",{headers:{cookie:"gk_demo="+c.repeat(64)}}));
 const [a,b]=await Promise.all(requests.map(r=>handler(r).then(x=>x.json())));
 expect(a.root).not.toBe(b.root);
 expect(a.demo).toBe(true);
 expect(a.role.role).toBe("maker");
 expect(isJudge()).toBe(false);
 expect((await handler(new Request("https://demo.test/api/uploads"))).status).toBe(403);
 expect((await handler(new Request("https://demo.test/api/case",{method:"POST",headers:{cookie:"gk_demo="+"a".repeat(64),origin:"https://another.test"}}))).status).toBe(403);
});
