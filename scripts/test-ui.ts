// What the pages do with input: overlapping model reads, numbers being typed,
// values a link carries, the Custom tab. Run: node scripts/test-ui.ts

import { readdirSync, readFileSync } from "node:fs";
import type { Anatomy } from "../src/lib/anatomy.ts";
import { weightsBytes, type ModelArch } from "../src/lib/calc.ts";
import { idsFromQuery, needsRead } from "../src/lib/compareSnapshot.ts";
import { withTyped } from "../src/lib/customArch.ts";
import { latest } from "../src/lib/latest.ts";
import { settledValue, typedValue } from "../src/lib/numberField.ts";
import { dtype, whole } from "../src/lib/urlState.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- overlapping model reads: the last choice wins ---");
{
  const req = latest();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let shown = "";
  const read = async (id: string, ms: number) => {
    const current = req.begin();
    await wait(ms);
    if (current()) shown = id;
  };
  await Promise.all([read("slow", 30), read("fast", 5)]);
  check("a slow answer does not replace a newer choice", shown === "fast", shown);
  await Promise.all([read("first", 5), read("second", 30)]);
  check("nor is it shown on the way to it", shown === "second", shown);
  const pending = read("late", 5);
  req.cancel();
  await pending;
  check("a choice made without a read drops the running one", shown === "second", shown);
}

console.log("--- a number being typed ---");
{
  /** Types `text` a character at a time into a field showing `value`, then leaves it. */
  const type = (value: number, text: string, min?: number, max?: number) => {
    const seen: number[] = [];
    for (let i = 1; i <= text.length; i++) {
      const v = typedValue(text.slice(0, i), min, max);
      if (v !== null) seen.push((value = v));
    }
    return { seen, value: settledValue(text, min, max) ?? value };
  };
  check("16384 into a field that starts at 256", type(8192, "16384", 256).value === 16384);
  check("…without passing through anything below 256", type(8192, "16384", 256).seen.every((v) => v >= 256));
  check("0.5 into a field that starts at 0.001", type(1, "0.5", 0.001).value === 0.5);
  check("below the minimum: held to it on leaving", type(8192, "12", 256).value === 256);
  check("above the maximum: the same", type(1, "900", 1, 512).value === 512 && type(1, "900", 1, 512).seen.every((v) => v <= 512));
  check("an emptied field keeps its value", type(8192, "", 256).value === 8192 && settledValue("  ") === null);
  check("not a number: ignored", typedValue("-") === null && typedValue("Infinity") === null);
}

console.log("--- a <label> never wraps a row of buttons ---");
{
  const dirs = ["../src/pages/", "../src/components/"];
  let n = 0;
  for (const d of dirs)
    for (const f of readdirSync(new URL(d, import.meta.url)).filter((x) => x.endsWith(".tsx")))
      for (const m of readFileSync(new URL(d + f, import.meta.url), "utf8").matchAll(/<Field( group)?\s[^\n]*>\s*<Segmented/g)) {
        n++;
        check(`${f}: ${m[0].split("\n")[0]}`, !!m[1]);
      }
  check("every such field was looked at", n === 7, String(n));
}

console.log("--- numbers and precisions a link carries ---");
{
  check("a negative, infinite or unreadable count falls back", ["-8", "Infinity", "abc", "0", null].every((v) => whole(v, 16, 1, 512) === 16));
  check("a good one is kept, held to the field's limits", whole("4", 1, 1, 512) === 4 && whole("9999", 1, 1, 512) === 512 && whole("0.3", 8192, 512) === 512);
  check("fp4 is not a precision", dtype("fp4") === undefined && dtype("fp8") === "fp8" && dtype("toString") === undefined);
}

console.log("--- the Custom tab ---");
{
  // Llama 3.1 8B as an INT4 checkpoint ships it.
  const q: ModelArch = {
    numParams: 8e9, numLayers: 32, hiddenSize: 4096, numAttentionHeads: 32, numKeyValueHeads: 8, vocabSize: 128256,
    shipped: { dtype: "int4", bytes: 5.7e9 }, activeParams: 4e9,
  };
  const big = withTyped(q, { numParams: 70e9 })!;
  const { shipped: _s, activeParams: _a, ...plain } = q;
  check("8B made 70B weighs what 70B weighs", weightsBytes(big, "int4") === weightsBytes({ ...plain, numParams: 70e9 }, "int4"), `${(weightsBytes(big, "int4") / 2 ** 30).toFixed(2)} GiB`);
  check("…and reads all of it", big.activeParams === undefined);
  check("another field leaves the checkpoint's bytes", withTyped(q, { numLayers: 40 })!.shipped?.bytes === 5.7e9);
  for (const v of [0, -4, NaN, Infinity]) check(`${v} heads are refused`, withTyped(q, { numAttentionHeads: v }) === null && withTyped(q, { numKeyValueHeads: v }) === null);
  check("the optional head size can be cleared", withTyped({ ...q, headDim: 128 }, { headDim: undefined })!.headDim === undefined);
}

console.log("--- the comparison's columns ---");
{
  check("a model named twice is one column", idsFromQuery("a/b,a/b, c/d ,", 4).join() === "a/b,c/d");
  check("no more than the page holds, none for no list", idsFromQuery("a,b,c,d,e", 4).length === 4 && idsFromQuery(null, 4).length === 0);
  const read = { loading: false, anatomy: { downloads: 5 } as Anatomy };
  check("a column that was read is not read again", !needsRead(read) && !needsRead({ loading: true }));
  check("a new, failed or unanswered one is", needsRead(undefined) && needsRead({ loading: false, error: true }) && needsRead({ loading: false, anatomy: {} as Anatomy }));
  check("the page's own copy is refreshed", needsRead({ ...read, asOf: "2026-10-31" }));
}

if (fails) {
  console.log(`\n${fails} FAILED`);
  process.exit(1);
}
console.log("\nall passed");
