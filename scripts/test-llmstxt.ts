// The attention column of llms-full.txt (code audit 2026-12-24, D9): every model
// without a tag of its own was listed as GQA, Phi-3 mini's 32 of 32 heads included.
// Run: node scripts/test-llmstxt.ts   (writes the files into a temporary folder)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { attentionType } from "./concepts.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const dir = mkdtempSync(join(tmpdir(), "llmscale-llmstxt-"));
try {
  // One page of each kind, which is all the script asks of a build.
  for (const rel of ["index.html", "concepts/a.html", "models/a.html", "gpus/a.html"]) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), `<title>T</title><meta name="description" content="d"><link rel="canonical" href="https://example.test/${rel}">`);
  }
  execFileSync(process.execPath, [fileURLToPath(new URL("./llmsTxt.ts", import.meta.url)), dir], { stdio: "ignore" });
  const rows = readFileSync(join(dir, "llms-full.txt"), "utf8").split("\n");
  const column = (hfId: string) => rows.find((l) => l.includes(`| \`${hfId}\` |`))?.split("|")[5].trim();

  check("Phi-3 mini (32 of 32 heads) is MHA", column("microsoft/Phi-3-mini-4k-instruct") === "MHA", column("microsoft/Phi-3-mini-4k-instruct"));
  const plain = /^(GQA|MQA|MHA)$/;
  const wrong = KNOWN_MODELS.filter((m) => {
    const c = column(m.hfId);
    return c === undefined || (plain.test(c) && c !== (m.numKeyValueHeads === m.numAttentionHeads ? "MHA" : m.numKeyValueHeads === 1 ? "MQA" : "GQA"));
  });
  check(`all ${KNOWN_MODELS.length} models name the attention their heads give`, !wrong.length, wrong.map((m) => `${m.hfId}: ${column(m.hfId)}`).join(", "));
  const one = { ...KNOWN_MODELS.find((m) => m.hfId === "microsoft/Phi-3-mini-4k-instruct")!, numKeyValueHeads: 1 };
  check("one key-value head is MQA", attentionType(one) === "MQA");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
