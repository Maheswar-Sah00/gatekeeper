// File-backed store for the single demo case (server only).
import fs from "node:fs";
import path from "node:path";
import type { CaseState } from "./case";
import { caseFromExtraction, loadExtraction, PROCESSED_DIR } from "./case-from-extraction";
import { sampleCase } from "./sample-case";

const FILE = path.join(PROCESSED_DIR, "case-state.json");

export function freshCase(): CaseState {
  const x = loadExtraction();
  return x ? caseFromExtraction(x) : sampleCase();
}

export function loadCase(): CaseState {
  if (fs.existsSync(FILE)) return JSON.parse(fs.readFileSync(FILE, "utf8")) as CaseState;
  const s = freshCase();
  saveCase(s);
  return s;
}

export function saveCase(s: CaseState) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(s, null, 1));
}
