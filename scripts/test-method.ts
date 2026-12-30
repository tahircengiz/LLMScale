// The methodology page's claims, against what measured.ts works out from the
// fixtures and the engine, and the page as built.
// Run after a build: node scripts/test-method.ts [dist]

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ENABLED_LANGS, LANG_META, FEED_LANGS, feedLangFor } from "../src/lib/langs.ts";
import { SITE_URL } from "../src/lib/site.ts";
import { METHODOLOGY_FILE } from "../src/lib/staticPages.ts";
import { off, PUBLISHED, PUBLISHED_TTFT, RTX, STARTUPS, STRIX, within, worst } from "./measured.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- what the prose says about the numbers ---");
const furthest = STARTUPS.reduce((a, b) => (Math.abs(off(b.weights.ours, b.weights.vllm)) > Math.abs(off(a.weights.ours, a.weights.vllm)) ? b : a));
check("weights: the largest miss is Gemma 3 1B, under vLLM's", furthest.model === "gemma-3-1b-it" && furthest.weights.ours < furthest.weights.vllm, `${furthest.model} ${off(furthest.weights.ours, furthest.weights.vllm).toFixed(3)}`);
const overhead = Math.max(...STARTUPS.map((s) => Math.abs(s.overhead.ours - s.overhead.vllm)));
check("overhead: every startup within 0.3 GiB", STARTUPS.length === 17 && overhead < 0.3, `${overhead.toFixed(2)} GiB over ${STARTUPS.length}`);
const decodeWorst = RTX.decode.reduce((a, b) => (Math.abs(off(b.ours, b.measured)) > Math.abs(off(a.ours, a.measured)) ? b : a));
check("decode: the furthest is a MoE model", decodeWorst.moe, decodeWorst.model);
const dense = RTX.decode.filter((t) => !t.moe);
check("decode: every dense load within 10%, and most of all of them", worst(dense) <= 0.1 && within(RTX.decode, 0.1) / RTX.decode.length > 0.8, `${within(RTX.decode, 0.1)} of ${RTX.decode.length}`);
const moe = RTX.ttft.filter((t) => t.moe);
check("decode: a MoE's mid-size batches are where it is too slow", RTX.decode.filter((t) => off(t.ours, t.measured) > 0.1).every((t) => t.moe && t.n >= 4 && t.n <= 32));
check("first token: a MoE's estimate is usually too fast", moe.filter((t) => t.ours < t.measured).length > moe.length / 2);
check("Strix Halo: one request within 15%", worst(STRIX.decode.filter((t) => t.n === 1)) < 0.15);
check("Strix Halo: never much slower than measured, and past one request less than half the speed at worst", STRIX.decode.every((t) => off(t.ours, t.measured) < 0.1) && worst(STRIX.decode) > 0.5);
const at = (id: string, dtype: string) => PUBLISHED.find((p) => p.id === id && p.dtype === dtype)!;
check("NIM's H200 at BF16 is slower than its H100", at("N4", "bf16").published > at("N2", "bf16").published);
check("gpt-oss-120b on eight B200s runs ahead of the estimate", off(at("T1", "int4").ours, at("T1", "int4").published) > 0.3);
check("every published source is linked", [...PUBLISHED, ...PUBLISHED_TTFT].every((p) => p.url.startsWith("https://")));

console.log("\n--- links to it ---");
check("each language's link leads to a page that is written", ENABLED_LANGS.every((l) => (FEED_LANGS as readonly string[]).includes(feedLangFor(l))) && feedLangFor("tr") === "tr" && feedLangFor("de") === "en");

const outDir = process.argv[2] ?? "dist";
if (!existsSync(join(outDir, "index.html"))) {
  console.log(`SKIP  no ${outDir}/ (run npm run build first)`);
} else {
  console.log("\n--- the page as built ---");
  const read = (rel: string) => readFileSync(join(outDir, rel), "utf8");
  for (const lang of ENABLED_LANGS) {
    const rel = `${LANG_META[lang].prefix}${METHODOLOGY_FILE}`;
    const written = (FEED_LANGS as readonly string[]).includes(lang);
    if (existsSync(join(outDir, rel)) !== written) check(`${rel} is ${written ? "" : "not "}written`, false);
    const to = `/${LANG_META[feedLangFor(lang)].prefix}${METHODOLOGY_FILE}`;
    // The app's pages and the guides draw their footers from different code.
    for (const from of ["index.html", "models/index.html"]) {
      const html = read(`${LANG_META[lang].prefix}${from}`);
      check(`${LANG_META[lang].prefix}${from} links to ${to}`, html.includes(`href="${to}"`));
    }
  }
  for (const lang of FEED_LANGS) {
    const html = read(`${LANG_META[lang].prefix}${METHODOLOGY_FILE}`);
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)"/g)].map((m) => m[1]).sort();
    check(`${lang}: its other versions are the ones that exist`, alternates.join() === [...FEED_LANGS, "x-default"].sort().join(), alternates.join());
    check(`${lang}: names its author`, html.includes('"@type":"TechArticle"') && html.includes('"name":"Tahir Ali Cengiz"'));
    check(`${lang}: no figure came out broken`, !/NaN|undefined|Infinity/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")));
    check(`${lang}: a row for every startup and published figure`, (html.match(/<tr><th scope="row">/g) ?? []).length === 5 + STARTUPS.length + 7 + 2 + PUBLISHED.length + PUBLISHED_TTFT.length);
  }
  const sitemap = read("sitemap.xml");
  check("the sitemap lists both", FEED_LANGS.every((l) => sitemap.includes(`<loc>${SITE_URL}${LANG_META[l].prefix}${METHODOLOGY_FILE}</loc>`)));
  check("llms.txt lists it, apart from the tools", (read("llms.txt").match(/\]\([^)]+methodology\.html\)/g) ?? []).length === 1);
}

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
