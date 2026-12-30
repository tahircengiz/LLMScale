// The model pages answer their own title: the first sentence gives the memory and
// GPUs that hold it, and a table gives how many of each common GPU serve it. Every
// figure on the built pages is worked out again here with the engine.
// Run after a build: node scripts/test-model-answer.ts [dist]

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { calculate, type Dtype } from "../src/lib/calc.ts";
import { formatGiB, localizeDecimals } from "../src/lib/format.ts";
import { cardsFor, GPUS, needOn, runsVllm, usableGiB } from "../src/lib/gpus.ts";
import { ENABLED_LANGS, feedLangFor, LANG_META, type Lang } from "../src/lib/langs.ts";
import { KNOWN_MODELS, type KnownModel } from "../src/lib/models.ts";
import { METHODOLOGY_FILE, modelPageFile } from "../src/lib/staticPages.ts";
import { PAGE_TEXT } from "./locales/index.ts";
import { ctxK } from "./shell.ts";

const outDir = process.argv[2] ?? "dist";
if (!existsSync(join(outDir, "index.html"))) {
  console.log(`SKIP  no ${outDir}/ (run npm run build first)`);
  process.exit(0);
}
let fails = 0;
/** Reports a property over every page, naming a few that break it. */
const check = (name: string, total: number, off: string[]) => {
  const ok = total > 0 && off.length === 0;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  — ${total - off.length} of ${total}${off.length ? `; not ${off.slice(0, 3).join(" | ")}` : ""}`);
  if (!ok) fails++;
};

const DTYPES: Dtype[] = ["bf16", "fp8", "int4"];
const LIMIT = 64;
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const at = (m: KnownModel, weightDtype: Dtype) => ({ arch: m, weightDtype, kvDtype: "fp16" as Dtype, contextLength: Math.min(8192, m.maxContext ?? 8192), concurrency: 1 });
const byName = new Map(GPUS.map((g) => [g.name, g]));

const pages = ENABLED_LANGS.flatMap((lang) =>
  KNOWN_MODELS.map((m) => ({ lang, m, rel: `${LANG_META[lang].prefix}${modelPageFile(m.id)}` }))
).map((p) => ({ ...p, html: readFileSync(join(outDir, p.rel), "utf8") }));
const gib = (lang: Lang, n: number) => localizeDecimals(formatGiB(n), lang);

console.log("--- the first sentence ---");
const firstOf = (html: string) => text(html.match(/<\/h1>\s*<p>([\s\S]*?)<\/p>/)?.[1] ?? "");
check("a paragraph of one sentence follows the h1", pages.length, pages.filter((p) => !/^[^。।]+[.。।]$/.test(firstOf(p.html)) || /[.!?] \p{Lu}/u.test(firstOf(p.html).replaceAll(p.m.displayName, ""))).map((p) => p.rel));
check("it names the model, the context, and the BF16 and INT4 totals of the engine", pages.length, pages.filter((p) => {
  const s = firstOf(p.html);
  const c = at(p.m, "bf16").contextLength;
  return ![p.m.displayName, ctxK(c), "BF16", "INT4", gib(p.lang, calculate(at(p.m, "bf16")).totalGiB), gib(p.lang, calculate(at(p.m, "int4")).totalGiB)].every((x) => s.includes(x));
}).map((p) => p.rel));
check("the GPUs it names hold the model, and no fewer do", pages.length, pages.filter((p) => {
  const named = [...firstOf(p.html).matchAll(/(\d+)× /g)].map((x) => {
    const rest = firstOf(p.html).slice(x.index + x[0].length);
    const name = [...byName.keys()].filter((n) => rest.startsWith(n)).sort((a, b) => b.length - a.length)[0];
    return { n: Number(x[1]), g: byName.get(name) };
  });
  const [a, b = a] = named;
  return !a?.g || !b?.g || cardsFor(at(p.m, "bf16"), a.g) !== a.n || cardsFor(at(p.m, "int4"), b.g) !== b.n;
}).map((p) => p.rel));

console.log("\n--- how many GPUs ---");
const rowsOf = (p: (typeof pages)[number]) => {
  const h2 = PAGE_TEXT[p.lang].model.h2Count(p.m.displayName);
  const table = p.html.split(`<h2>${h2}</h2>`)[1]?.match(/^\s*<div class="scroll"><table class="counts">([\s\S]*?)<\/table>/)?.[1] ?? "";
  return [...table.matchAll(/<tr><th scope="row">([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)].map((r) => ({ name: text(r[1]), cells: [...r[2].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => c[1]) }));
};
const tables = pages.map((p) => ({ ...p, rows: rowsOf(p) }));
check("the table is in the HTML, a row per GPU and a cell per precision", tables.length, tables.filter((t) => t.rows.length < 8 || t.rows.some((r) => r.cells.length !== 3 || !byName.has(r.name))).map((t) => t.rel));
check("it lists no GPU vLLM does not run on", tables.length, tables.filter((t) => t.rows.some((r) => !runsVllm(byName.get(r.name)!))).map((t) => t.rel));
const cells = tables.flatMap((t) => t.rows.flatMap((r) => r.cells.map((html, i) => ({ t, g: byName.get(r.name)!, d: DTYPES[i], html }))));
const where = (c: (typeof cells)[number]) => `${c.t.rel} ${c.g.name} ${c.d}: ${text(c.html)}`;
check("every count is the engine's (cardsFor), or says why there is none", cells.length, cells.filter((c) => {
  const n = cardsFor(at(c.t.m, c.d), c.g);
  const shown = text(c.html.replace(/<small>[\s\S]*/, ""));
  if (c.g.unified) return n === 1 ? shown !== "1" : shown !== `✗${PAGE_TEXT[c.t.lang].model.doesNotFit}`;
  return shown !== (n !== null && n <= LIMIT ? String(n) : `>${LIMIT}`);
}).map(where));
const counted = cells.filter((c) => c.html.includes("<small>"));
check("the split shown multiplies to the count", counted.length, counted.filter((c) => {
  const split = [...c.html.matchAll(/(?:TP|PP|DP) (\d+)/g)].reduce((n, x) => n * Number(x[1]), 1);
  return split !== Number(c.html.match(/^\d+/)?.[0]);
}).map(where));
const single = counted.filter((c) => /^1 </.test(c.html));
check("a count stays apart from the figures under it without the tags", counted.length, counted.filter((c) => !/^\d+ \D*/.test(text(c.html)) || /\d<small>/.test(c.html)).map(where));
check("on one GPU the memory shown is what the model needs there", single.length, single.filter((c) => !c.html.includes(`<small>${gib(c.t.lang, needOn(at(c.t.m, c.d), c.g))}</small>`)).map(where));
check("no GPU is shown past its budget", counted.length, counted.filter((c) => {
  const shown = text(c.html.match(/<small>([^<]*)<\/small>$/)?.[1] ?? "").replace(",", ".");
  // Half a unit of the last digit shown.
  return !(parseFloat(shown) <= usableGiB(c.g) + 0.5);
}).map(where));

console.log("\n--- its assumptions ---");
check("the note gives the context, vLLM's share and each abbreviation the table uses", tables.length, tables.filter((t) => {
  const T = PAGE_TEXT[t.lang].model.count;
  const said = text(t.html);
  const shown = t.rows.flatMap((r) => r.cells).join("");
  const need = (used: boolean, s: string) => used === said.includes(text(s.replaceAll(">", "&gt;")));
  return !said.includes(T.assume({ ctx: ctxK(at(t.m, "bf16").contextLength), util: 100, shared: 92 })) ||
    !need(shown.includes("TP "), T.tp({ heads: t.m.numAttentionHeads, kvHeads: t.m.numKeyValueHeads })) ||
    !need(shown.includes("PP "), T.pp) || !need(shown.includes("+ EP"), T.ep) ||
    !need(shown.includes("&gt;"), T.over(LIMIT)) || !need(shown.includes("✗"), T.unified) || !said.includes(T.apple);
}).map((t) => t.rel));
check("it says the counts are estimates and links the methodology page", tables.length, tables.filter((t) => {
  const T = PAGE_TEXT[t.lang].model.count;
  const file = `${LANG_META[feedLangFor(t.lang)].prefix}${METHODOLOGY_FILE}`;
  return !existsSync(join(outDir, file)) || !new RegExp(`${escRe(T.estimate)}\\s*<a href="/${escRe(file)}"[^>]*>${escRe(T.method)}</a>`).test(t.html);
}).map((t) => t.rel));
// "29'ü", "137.6 GiB'ı": a figure's reading decides its suffix, so Turkish takes none here.
const tr = tables.filter((t) => t.lang === "tr");
check("Turkish puts no suffix on a figure", tr.length, tr.filter((t) => {
  const T = PAGE_TEXT.tr.model.count;
  return /(\d|GiB|GB)['’]\p{L}/u.test([firstOf(t.html), T.assume({ ctx: "8k", util: 100, shared: 92 }), T.tp({ heads: 64, kvHeads: 8 }), T.over(LIMIT)].join(" ").replace(/(BF16|INT4)'/g, ""));
}).map((t) => t.rel));

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
