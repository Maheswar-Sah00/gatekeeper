import fs from "node:fs";
import {readNewRhp} from "../src/lib/ingestion/general";
import {discover} from "../src/lib/ingestion/discovery";


const dir=process.argv[2];
const s=readNewRhp(JSON.parse(fs.readFileSync(dir+"/meesho.pdf.pages.json","utf8")),"");
console.log(s.fields.filter(f=>f.key==="bid_open_date").map(f=>[f.record.value,f.record.validationStatus]));
console.log((await discover(s)).discovery);
