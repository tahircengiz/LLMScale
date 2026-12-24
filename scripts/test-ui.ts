// What the pages do with input: overlapping model reads, numbers being typed,
// values a link carries, the Custom tab. Run: node scripts/test-ui.ts

import { readdirSync, readFileSync } from "node:fs";
import { latest } from "../src/lib/latest.ts";
import { settledValue, typedValue } from "../src/lib/numberField.ts";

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

if (fails) {
  console.log(`\n${fails} FAILED`);
  process.exit(1);
}
console.log("\nall passed");
