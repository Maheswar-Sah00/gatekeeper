import {createHash,randomBytes} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {homedir} from "node:os";
// Store once outside the repo. Never echo credentials to the terminal.
const root=resolve(homedir(),".gatekeeper");
mkdirSync(root,{recursive:true,mode:0o700});
const accounts=["maker","checker","viewer"].map(role=>({name:role,role,secret:randomBytes(32).toString("base64url")}));
const config=accounts.map(({name,role,secret})=>({name,role,sha256:createHash("sha256").update(secret).digest("hex")}));
writeFileSync(join(root,"accounts.json"),JSON.stringify(accounts,null,2),{flag:"wx",mode:0o600});
writeFileSync(join(root,"server.env"),"GATEKEEPER_ACCOUNTS="+JSON.stringify(config)+"\n",{flag:"wx",mode:0o600});
console.log("Generated review credentials in "+root+". Protect accounts.json. Pass only server.env to Docker.");
