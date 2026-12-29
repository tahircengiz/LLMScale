// Writes llms.txt: a plain-Markdown map of the site for language models
// (https://llmstxt.org).
//
//   node scripts/llmsTxt.ts [outDir=dist]
//
// Runs last in the build, from the built pages, the same way sitemap.ts does: the
// title, description and canonical URL of every English page, grouped by what the
// page is. A hand-written list is how a new page goes missing from it. Pages in
// the other languages are not listed one by one; the header says where they live.

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ENABLED_LANGS, FEED_LANGS, LANG_META } from "../src/lib/langs.ts";
import { FEED_HUB } from "../src/lib/feed.ts";
import { calculate, usesMla, type Dtype } from "../src/lib/calc.ts";
import { KNOWN_MODELS, type KnownModel } from "../src/lib/models.ts";
import { batchFor, GPUS, needOn, usableGiB, type Gpu } from "../src/lib/gpus.ts";
import { FEATURED_GPU_IDS, gpuPageFile, METHODOLOGY_FILE, modelPageFile } from "../src/lib/staticPages.ts";
import { formatGiB, formatParams } from "../src/lib/format.ts";
import { off, PUBLISHED, RTX, STARTUPS, within } from "./measured.ts";
import { attentionType } from "./concepts.ts";

/** The folders the other languages' pages live in: "tr/". */
const OTHER_LANG_DIRS = ENABLED_LANGS.map((l) => LANG_META[l].prefix).filter(Boolean);
/** The other languages by their English names, "Turkish under …/tr/", for the header. */
const NAMES = new Intl.DisplayNames(["en"], { type: "language" });
function otherLanguages(root: string, langs: readonly (typeof ENABLED_LANGS)[number][] = ENABLED_LANGS, suffix = ""): string {
  const each = langs.filter((l) => LANG_META[l].prefix).map((l) => `${NAMES.of(LANG_META[l].hreflang)} under ${root}${LANG_META[l].prefix}${suffix}`);
  return each.length > 1 ? `${each.slice(0, -1).join(", ")} and ${each.at(-1)}` : each.join("");
}

const outDir = process.argv[2] ?? "dist";

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith(".html")) yield path;
  }
}

const unescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

interface Entry { rel: string; url: string; title: string; description: string }
const entries: Entry[] = [];
for (const path of htmlFiles(outDir)) {
  const rel = relative(outDir, path).replaceAll("\\", "/");
  if (OTHER_LANG_DIRS.some((d) => rel.startsWith(d))) continue;
  const html = readFileSync(path, "utf8");
  if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) continue;
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1];
  if (!url || !title || !description) throw new Error(`${rel}: needs a canonical URL, a title and a description`);
  entries.push({ rel, url, title: unescape(title).replace(/\s*\|\s*LLMScale$/, ""), description: unescape(description) });
}

const home = entries.find((e) => e.rel === "index.html");
if (!home) throw new Error(`${outDir}/index.html not found`);
const isHub = (e: Entry) => /(^|\/)index\.html$/.test(e.rel) && e.rel !== "index.html";
const section = (test: (e: Entry) => boolean) =>
  entries.filter((e) => test(e) && !isHub(e)).sort((a, b) => (a === home ? -1 : b === home ? 1 : a.title.localeCompare(b.title)));
const list = (items: Entry[]) => items.map((e) => `- [${e.title}](${e.url}): ${e.description}`).join("\n");
const hubUrl = (folder: string) => entries.find((e) => e.rel === `${folder}/index.html`)?.url;

const tools = section((e) => !e.rel.includes("/") && e.rel !== METHODOLOGY_FILE);
const methodology = entries.find((e) => e.rel === METHODOLOGY_FILE);
const concepts = section((e) => e.rel.startsWith("concepts/"));
const models = section((e) => e.rel.startsWith("models/"));
const gpus = section((e) => e.rel.startsWith("gpus/"));
if (!tools.length || !concepts.length || !models.length || !gpus.length) throw new Error("llms.txt: a section came out empty");
// The news feed is listed only when the build has posts (scripts/genFeed.ts),
// newest first: its posts are dated, and the latest are the ones worth reading.
const news = entries.filter((e) => /^feed\/\d{4}-\d{2}-\d{2}-/.test(e.rel)).sort((a, b) => b.rel.localeCompare(a.rel)).slice(0, 30);
const feedOther = otherLanguages(home.url, FEED_LANGS, FEED_HUB);
const newsNote = [hubUrl("feed") ? `Overview: ${hubUrl("feed")}` : "", feedOther ? `Also in ${feedOther}.` : ""].filter(Boolean).join(" ");
const newsSection = news.length ? `\n## Feed\n\n${newsNote ? `${newsNote}\n\n` : ""}${list(news)}\n` : "";

const overheadMiss = Math.max(...STARTUPS.map((s) => Math.abs(s.overhead.ours - s.overhead.vllm)));
// Published figures the engine's constants were not fitted to.
const unfitted = PUBLISHED.filter((p) => !p.fitted).map((p) => ({ ours: p.ours, measured: p.published }));

const text = `# LLMScale

> LLMScale works out how much GPU memory a large language model needs — weights, KV cache, context window and concurrent users — from each model's own architecture, and which GPUs hold it. It runs entirely in the browser, with no account and no backend. ${OTHER_LANG_DIRS.length ? `Every tool and guide also exists in ${otherLanguages(home.url)}.` : ""}

## What sets LLMScale apart from \`params × 2\` calculators

- **Real architectures from Hugging Face \`config.json\`**: handles GQA, DeepSeek MLA (~25× smaller KV cache than naive math on DeepSeek-V3), DeepSeek-V3.2/V4 sparse & compressed attention, hybrid linear/Mamba state blocks (Qwen3.5/3.6/3.8, Kimi-K3), sliding-window caps (Gemma 4, gpt-oss), MoE total vs active weights, and native FP8/MXFP4/AWQ tensor sizes.
- **Measured vLLM 0.31.0 overhead**: runtime buffers, profiling peak and CUDA graphs per GPU tier — checked against ${STARTUPS.length} real vLLM startups on one 12 GB GPU, at most ${overheadMiss.toFixed(2)} GiB off.
- **End-to-end sizing suite**: VRAM sizing, LoRA/QLoRA/full fine-tuning (checked against ZeRO & QLoRA papers), capacity planning (RPS/TTFT/TPOT → replicas & TP), tuned \`vllm serve\` flags, \`config.json\` & serving-file inspection, and 45+ vendor-sourced GPU datasheets.
${methodology ? `- **Full methodology & benchmarks**: [${methodology.title}](${methodology.url}) (Turkish: ${home.url}tr/${METHODOLOGY_FILE}).\n` : ""}
Every figure comes from one engine. Weights are parameters × bytes per parameter (FP32 4, BF16/FP16 2, FP8/INT8 1, INT4 about 4.25 bits with its scales, the embedding and output layer kept 16-bit); a checkpoint that ships quantized is sized by its own files. The KV cache is 2 × layers × key-value heads × head dimension × bytes × context × concurrent sequences, read from each model's config.json; models with multi-head latent attention (DeepSeek) cache layers × (kv_lora_rank + qk_rope_head_dim) × bytes per token instead. The overhead is vLLM's on each GPU: runtime buffers, the peak of its profiling pass and its CUDA graphs, at the batch it profiles with on that card, plus what vLLM 0.36 leaves free: the CUDA context and a margin of at least 1 GiB (2 on ROCm), read from its source and not yet measured. A discrete GPU is budgeted at vLLM's default --gpu-memory-utilization, all of its memory; Strix Halo and DGX Spark at 92% of what the GPU reports; a Mac at the share its GPU can address. Mixture-of-Experts models need memory for every expert but decode through the active ones. The engine is checked against published results: ZeRO's 16 bytes per parameter for mixed-precision Adam, QLoRA fine-tuning a 65B model on one 48 GB GPU, DeepSeek-V2's MLA cache formula, gpt-oss-120b fitting one 80 GB GPU, and MoE model cards' active parameter counts. Sliding-window and hybrid layers are sized as vLLM reserves them, and the overhead and the cache are checked against ${STARTUPS.length} real vLLM startups. Decode speed is the slower of memory bandwidth at 92% of the vendor's peak and dense tensor throughput, plus a fixed cost per layer for every step and two all-reduces per layer across GPUs, and time to first token comes from the prompt's FLOPs plus about 6 ms per request; tensor throughput is taken at 90% of the rated peak on GeForce cards, as measured with vLLM on an RTX 4070 Ti, and at 60% elsewhere, an estimate; on an RTX 4070 Ti ${within(RTX.decode, 0.1)} of ${RTX.decode.length} measured decode speeds land within 10%, and ${within(unfitted, 0.15)} of ${unfitted.length} published figures for other GPUs within 15%, the furthest ${Math.round(Math.max(...unfitted.map((p) => Math.abs(off(p.ours, p.measured)))) * 100)}% off; the capacity planner turns requests per second and latency targets into replicas and GPUs from them. The figures are for capacity planning; bursty traffic and engines other than vLLM are not modelled.

## Tools

${list(tools)}

## Concepts

${hubUrl("concepts") ? `Overview: ${hubUrl("concepts")}\n\n` : ""}${list(concepts)}

## Models

${hubUrl("models") ? `Overview: ${hubUrl("models")}\n\n` : ""}${list(models)}

## GPUs

${hubUrl("gpus") ? `Overview: ${hubUrl("gpus")}\n\n` : ""}${list(gpus)}
${newsSection}
## Optional

- [Full engine reference (llms-full.txt)](${home.url}llms-full.txt): pre-computed BF16/FP8/INT4 VRAM tables for all ${KNOWN_MODELS.length} bundled models and ${FEATURED_GPU_IDS.length} featured GPUs in one Markdown file.
- [Source code](https://github.com/tahircengiz/LLMScale): the calculator, its engine and its tests, under the GNU AGPL-3.0-only licence.
`;

writeFileSync(join(outDir, "llms.txt"), text);

// Companion llms-full.txt (https://llmstxt.org): pre-computed reference tables
// from the same engine so AI systems can cite exact VRAM figures in one fetch.
const refCtx = (m: KnownModel) => Math.min(8192, m.maxContext ?? 8192);
const size = (m: KnownModel, d: Dtype, g?: Gpu) =>
  calculate({ arch: m, weightDtype: d, kvDtype: "fp16", contextLength: refCtx(m), concurrency: 1, batch: g ? batchFor(g) : undefined });
const allBySize = [...GPUS].sort((a, b) => usableGiB(a) - usableGiB(b));
const sortedModels = [...KNOWN_MODELS].sort((a, b) => a.family.localeCompare(b.family) || a.numParams - b.numParams);
const featuredGpus = FEATURED_GPU_IDS.map((id) => GPUS.find((g) => g.id === id)!).sort((a, b) => usableGiB(a) - usableGiB(b));

const archTag = (m: KnownModel) => {
  const tags: string[] = [];
  if (m.isMoE) tags.push("MoE");
  if (usesMla(m)) tags.push("MLA");
  if (m.compressedAttn) tags.push("CompressedAttn");
  if (m.sparseAttn) tags.push("SparseAttn");
  if (m.stateLayers) tags.push("HybridState");
  if (m.slidingLayers) tags.push("SlidingWindow");
  if (m.lookupOnHost) tags.push("HostLookup");
  return tags.length ? tags.join(", ") : attentionType(m);
};

const modelRows = sortedModels.map((m) => {
  const ctx = refCtx(m);
  const bf16 = size(m, "bf16").totalGiB;
  const fp8 = size(m, "fp8").totalGiB;
  const int4 = size(m, "int4").totalGiB;
  const smallInt4 = allBySize.find((g) => !g.noVllm && needOn({ arch: m, weightDtype: "int4", kvDtype: "fp16", contextLength: ctx, concurrency: 1 }, g) <= usableGiB(g));
  const active = m.activeParams ? formatParams(m.activeParams) : "—";
  const maxCtx = m.maxContext ? `${Math.round(m.maxContext / 1024)}k` : "—";
  return `| [${m.displayName}](${home.url}${modelPageFile(m.id)}) | \`${m.hfId}\` | ${formatParams(m.numParams)} | ${active} | ${archTag(m)} | ${formatGiB(bf16)} | ${formatGiB(fp8)} | ${formatGiB(int4)} | ${maxCtx} | ${smallInt4 ? smallInt4.name : "Multi-GPU"} |`;
}).join("\n");

const gpuRows = featuredGpus.map((g) => {
  const u = usableGiB(g);
  const fit = (d: Dtype) => KNOWN_MODELS.filter((m) => size(m, d, g).totalGiB <= u).length;
  return `| [${g.name}](${home.url}${gpuPageFile(g.id)}) | ${g.category} | ${formatGiB(g.totalGiB ?? g.vramGiB)} | ${formatGiB(u)} | ${g.bandwidthGBs ? `${g.bandwidthGBs} GB/s` : "—"} | ${fit("bf16")} | ${fit("fp8")} | ${fit("int4")} |`;
}).join("\n");

const fullText = `${text}
---

## Pre-computed Model VRAM Table (1 user, 8k context, FP16 KV cache, vLLM defaults)

| Model | Hugging Face ID | Params | Active | Architecture | BF16 | FP8 | INT4 | Max Context | Smallest Single GPU (INT4) |
|---|---|---:|---:|---|---:|---:|---:|---:|---|
${modelRows}

## Pre-computed Featured GPU Table (models fitting out of ${KNOWN_MODELS.length} bundled models at 8k context)

| GPU | Tier | Memory | vLLM budget | Bandwidth | Fits BF16 | Fits FP8 | Fits INT4 |
|---|---|---:|---:|---:|---:|---:|---:|
${gpuRows}
`;

writeFileSync(join(outDir, "llms-full.txt"), fullText);
console.log(`ok    llms.txt + llms-full.txt  ${tools.length} tools, ${concepts.length} concepts, ${models.length} models, ${gpus.length} GPUs${news.length ? `, ${news.length} feed posts` : ""}`);
