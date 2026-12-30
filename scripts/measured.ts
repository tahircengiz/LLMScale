// LLMScale's estimates beside what was measured, for the methodology page
// (scripts/genMethod.ts) and its test. Every figure is read from the fixtures or
// worked out by the engine when the page is built, so the page cannot claim an
// agreement the engine no longer has.
//
// Measured here: vLLM 0.36.0 on an RTX 4070 Ti (docs/olcum-vllm-0.36-2026-12-30.md) and
// vLLM's ROCm build on a Strix Halo (docs/audit-2026-10-15/olcum-kampanyasi-2026-10-16.md);
// logs and timings in scripts/fixtures/vllm/. The same models under 0.31.0 are there too.
// Published by others: docs/audit-2026-10-15/hiz-kaynaklari.md, whose row ids are kept.
// The same comparisons are held to a tolerance in test-vllmlog.ts and test-audit3.ts.

import { readFileSync } from "node:fs";
import { archFromConfig, weightFileBytes } from "../src/lib/hf.ts";
import { BYTES_PER_GIB, kvReservedPerSeq, kvRulesOf, weightsBytes, type Dtype, type ModelArch } from "../src/lib/calc.ts";
import { GPUS, stepDevice } from "../src/lib/gpus.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { CONTEXT_GIB, MARGIN_FLOOR_GIB, MARGIN_FRACTION, overheadPerGpu, SMALL_CARD_BATCH } from "../src/lib/overhead.ts";
import { CONSUMER_LAYER_MS, decodeStep, prefillTime, type StepDevice } from "../src/lib/perf.ts";
import { parseVllmLog, type VllmLog } from "../src/lib/vllmLog.ts";

export const FIXTURES = "scripts/fixtures/vllm";
const read = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");
const log = (name: string) => parseVllmLog(read(`vllm/${name}.txt`));

interface Run {
  tag: string;
  id: string;
  weightDtype: Dtype;
  kind: "dense" | "moe" | "vl";
  params: number;
  shippedBytes?: number;
  config: unknown;
  api?: { ttftMs: Record<string, number>; itlMs: Record<string, number> };
}
const rtx = JSON.parse(read("vllm/calib-rtx4070ti-2026-12-30.json")) as { device: StepDevice; models: Run[] };
const strix = JSON.parse(read("vllm/calib-strixhalo-2026-10-17.json")) as { models: Run[] };

/** A measured model as the site would read it from its repository. */
const archOf = (r: Run): ModelArch => {
  const a = archFromConfig(r.config, r.params)!;
  return r.shippedBytes ? { ...a, shipped: { dtype: r.weightDtype, bytes: r.shippedBytes } } : a;
};
const short = (id: string) => id.slice(id.indexOf("/") + 1);

// ── startups: weights, overhead and the requests that fit ─────────────────────
export interface Startup {
  model: string;
  dtype: Dtype;
  tokens: number;
  seqs: number;
  /** Run with --skip-mm-profiling: the vision encoder is not profiled. */
  skip: boolean;
  weights: { ours: number; vllm: number };
  overhead: { ours: number; vllm: number };
  /** How many requests of `context` tokens the KV cache vLLM reserved holds. */
  requests?: { ours: number; vllm: number; context: number };
}

/** The runs of 2026-12-30: [log, repository snapshot or model tag, max_num_batched_tokens, max_num_seqs]. */
const RUNS: [string, string, number, number][] = [
  ["qwen3-0.6b", "Qwen_Qwen3-0.6B", 2048, 256],
  ["qwen3-0.6b-big", "Qwen_Qwen3-0.6B", 8192, 1024],
  ["qwen3-1.7b", "qwen3-1.7b", 2048, 256],
  ["qwen3-4b", "Qwen_Qwen3-4B", 2048, 256],
  ["qwen3-4b-t16384", "Qwen_Qwen3-4B", 16384, 256],
  ["qwen3-4b-big", "Qwen_Qwen3-4B", 8192, 1024],
  ["qwen3-4b-s16", "Qwen_Qwen3-4B", 8192, 16],
  ["qwen2.5-7b-awq", "Qwen_Qwen2.5-7B-Instruct-AWQ", 2048, 256],
  ["qwen3-8b-fp8", "RedHatAI_Qwen3-8B-FP8-dynamic", 2048, 256],
  ["gemma-3-1b", "unsloth_gemma-3-1b-it", 2048, 256],
  ["gemma-3-1b-big", "unsloth_gemma-3-1b-it", 8192, 1024],
  ["granite-4.0-h-micro", "ibm-granite_granite-4.0-h-micro", 2048, 256],
  ["granite-1b-a400m", "granite-1b-a400m", 2048, 256],
  ["granite-3b-a800m", "granite-3b-a800m", 2048, 256],
  ["qwen1.5-moe-gptq", "qwen1.5-moe-gptq", 2048, 256],
  ["qwen2.5-vl-3b", "qwen2.5-vl-3b", 2048, 256],
  ["qwen2.5-vl-3b-skip", "qwen2.5-vl-3b", 2048, 256],
];

/** What vLLM kept from the memory it found free, outside the weights and the cache.
 *  Where the model left less than the margin, the log gives a cache of 0, and what was
 *  short of it is worked out from the line's own figures. */
export function keptByVllm(p: VllmLog): number | undefined {
  if (p.startFreeGiB === undefined || p.weightsGiB === undefined || p.warmLeftGiB === undefined || p.transientGiB === undefined) return undefined;
  const kv = p.availableKvGiB || p.warmLeftGiB - Math.max(MARGIN_FLOOR_GIB.cuda, MARGIN_FRACTION * p.transientGiB);
  return p.startFreeGiB - p.weightsGiB - kv;
}

/** A run with --skip-mm-profiling: the encoder is there, its profile is not. */
const unprofiled = (a: ModelArch): ModelArch => ({ ...a, vision: a.vision && { ...a.vision, patches: 0 } });

function startup(name: string, model: string, arch: ModelArch, dtype: Dtype, tokens: number, seqs: number): Startup {
  const p = log(`1230-${name}`);
  const vllm = keptByVllm(p);
  if (vllm === undefined || p.weightsGiB === undefined) throw new Error(`${name}: no weights or warmup line in the log`);
  const skip = name.endsWith("-skip");
  const o = overheadPerGpu(skip ? unprofiled(arch) : arch, { tokens, seqs, extensible: SMALL_CARD_BATCH.extensible });
  return {
    model, dtype, tokens, seqs, skip,
    weights: { ours: weightsBytes(arch, dtype) / BYTES_PER_GIB, vllm: p.weightsGiB },
    // The CUDA context was on the card before vLLM looked: neither side counts it.
    overhead: { ours: o.totalGiB - CONTEXT_GIB, vllm },
    ...(p.maxConcurrency !== undefined && p.availableKvGiB !== undefined && p.maxModelLen !== undefined
      ? { requests: { ours: (p.availableKvGiB * BYTES_PER_GIB) / kvReservedPerSeq(arch, "bf16", p.maxModelLen, tokens, 1, undefined, kvRulesOf(p.version)), vllm: p.maxConcurrency, context: p.maxModelLen } }
      : {}),
  };
}

export const STARTUPS: Startup[] = RUNS.map(([name, from, tokens, seqs]) => {
  const run = rtx.models.find((m) => m.tag === from);
  if (run) return startup(name, short(run.id), archOf(run), run.weightDtype, tokens, seqs);
  const r = JSON.parse(read(`repos/${from}.json`));
  const arch = archFromConfig(r.config, r.numParams)!;
  const q = r.config.quantization_config;
  const dtype: Dtype = !q ? "bf16" : q.quant_method === "awq" ? "int4" : "fp8";
  return startup(name, short(r.id), q ? { ...arch, shipped: { dtype, bytes: weightFileBytes(r.files)! } } : arch, dtype, tokens, seqs);
});

// ── speed on our own machines ─────────────────────────────────────────────────
export interface Timing {
  model: string;
  dtype: Dtype;
  moe: boolean;
  /** Sequences decoded at once, or the prompt's tokens. */
  n: number;
  ours: number;
  measured: number;
}
/** Sequences of 128 tokens that generate 129: 192 held on average over the steps measured. */
const CTX = 192;

function timings(runs: Run[], d: StepDevice) {
  const measured = runs.filter((r) => r.api && r.kind !== "vl");
  const each = (pick: (r: Run) => Record<string, number>, ours: (r: Run, n: number) => number): Timing[] =>
    measured.flatMap((r) => Object.entries(pick(r)).map(([n, ms]) => ({ model: short(r.id), dtype: r.weightDtype, moe: r.kind === "moe", n: +n, ours: ours(r, +n), measured: ms })));
  return {
    decode: each((r) => r.api!.itlMs, (r, b) => decodeStep({ arch: archOf(r), weightDtype: r.weightDtype, kvDtype: "bf16", contextLength: CTX }, b, d)!.stepMs),
    ttft: each((r) => r.api!.ttftMs, (r, t) => prefillTime(archOf(r), r.weightDtype, t, { tflops: d.tflops!, bandwidthGBs: d.bandwidthGBs, computeEfficiency: d.computeEfficiency, layerMs: d.layerMs }).seconds * 1000),
  };
}
const halo = GPUS.find((g) => g.id === "amd-strixhalo-128")!;
export const RTX = timings(rtx.models, { ...rtx.device, layerMs: CONSUMER_LAYER_MS });
export const STRIX = timings(strix.models, stepDevice(halo));

// ── speeds others published ───────────────────────────────────────────────────
export interface Published {
  id: string;
  model: string;
  dtype: Dtype;
  gpus: string;
  engine: string;
  /** The constants were fitted to this figure; the rest are a check on them. */
  fitted: boolean;
  ours: number;
  published: number;
  url: string;
}
const NIM = "https://docs.nvidia.com/nim/benchmarking/llm/1.0.0/performance.html";
const AMD = "https://rocm.blogs.amd.com/artificial-intelligence/LLM_Inference/README.html";
const SPARK = "https://github.com/ggml-org/llama.cpp/blob/master/benches/dgx-spark/dgx-spark.md";
const TRT = "https://nvidia.github.io/TensorRT-LLM/1.1.0rc2/blogs/tech_blog/blog9_Deploying_GPT_OSS_on_TRTLLM.html";
const LLAMA_CPP = "https://github.com/ggml-org/llama.cpp/discussions/15396";
/** Milliseconds per token for one request: [row, published model, preset with its shape,
 *  precision, GPU, count, context, engine, fitted, published ms, source]. A
 *  selection from the collection, the ones the engine misses included. */
const FIGURES: [string, string, string, Dtype, string, number, number, string, boolean, number, string][] = [
  ["N1", "Llama 3.1 8B", "llama-3.1-8b", "fp8", "h100-80", 1, 1500, "NIM", false, 4.53, NIM],
  ["N2", "Llama 3.1 8B", "llama-3.1-8b", "bf16", "h100-80", 1, 1500, "NIM", false, 6.52, NIM],
  ["N3", "Llama 3.1 8B", "llama-3.1-8b", "fp8", "l40s-48", 1, 1500, "NIM", false, 13.97, NIM],
  ["N3", "Llama 3.1 8B", "llama-3.1-8b", "bf16", "l40s-48", 1, 1500, "NIM", false, 22.05, NIM],
  ["N4", "Llama 3.1 8B", "llama-3.1-8b", "fp8", "h200-141", 1, 1500, "NIM", false, 4.24, NIM],
  ["N4", "Llama 3.1 8B", "llama-3.1-8b", "bf16", "h200-141", 1, 1500, "NIM", false, 7.11, NIM],
  ["G1", "gpt-oss-20b", "gpt-oss-20b", "int4", "rtx5090-32", 1, 64, "llama.cpp", false, 1000 / 282.51, LLAMA_CPP],
  ["G2", "gpt-oss-20b", "gpt-oss-20b", "int4", "rtx4090-24", 1, 64, "llama.cpp", false, 1000 / 221.95, LLAMA_CPP],
  ["G3", "gpt-oss-120b", "gpt-oss-120b", "int4", "rtxpro6000-96", 1, 64, "llama.cpp", false, 1000 / 196.31, LLAMA_CPP],
  ["S1", "gpt-oss-20b", "gpt-oss-20b", "int4", "nv-dgxspark-128", 1, 16, "llama.cpp", false, 1000 / 83.43, SPARK],
  ["S2", "gpt-oss-120b", "gpt-oss-120b", "int4", "nv-dgxspark-128", 1, 16, "llama.cpp", false, 1000 / 58.72, SPARK],
  ["T1", "gpt-oss-120b", "gpt-oss-120b", "int4", "b200-192", 8, 2000, "TensorRT-LLM", false, 1000 / 420, TRT],
  ["N7", "Llama 3.3 70B", "llama-3.3-70b", "fp8", "h100-80", 2, 1500, "NIM", true, 18.67, NIM],
  ["N8", "Llama 3.1 70B", "llama-3.3-70b", "fp8", "h100-80", 4, 1500, "NIM", true, 14.24, NIM],
  ["A2", "Llama 3.1 70B", "llama-3.3-70b", "fp8", "h100-80", 8, 1150, "TensorRT-LLM", true, 20923 / 2048, AMD],
  ["A1", "Llama 3.1 70B", "llama-3.3-70b", "fp8", "mi300x-192", 8, 1150, "vLLM", true, 19089 / 2048, AMD],
  ["A3", "Llama 3.1 405B", "llama-3.1-405b", "fp8", "h100-80", 8, 1150, "TensorRT-LLM", true, 58916 / 2048, AMD],
  ["A3", "Llama 3.1 405B", "llama-3.1-405b", "fp8", "mi300x-192", 8, 1150, "vLLM", true, 51740 / 2048, AMD],
];
export const PUBLISHED: Published[] = FIGURES.map(([id, model, preset, dtype, gpu, n, ctx, engine, fitted, published, url]) => {
  const arch = KNOWN_MODELS.find((x) => x.id === preset);
  const g = GPUS.find((x) => x.id === gpu);
  if (!arch || !g) throw new Error(`${id}: no ${arch ? gpu : preset}`);
  const ours = decodeStep({ arch, weightDtype: dtype, kvDtype: "bf16", contextLength: ctx }, 1, stepDevice(g), n)!.stepMs;
  return { id, model, dtype, gpus: `${n}× ${g.name}`, engine, fitted, ours, published, url };
});

/** Time to a lone request's first token, Llama 3.1 8B under NIM: [row, precision, GPU,
 *  prompt tokens, fitted, published ms]. REQUEST_MS was set with the 200-token prompt. */
const PROMPTS: [string, Dtype, string, number, boolean, number][] = [
  ["N1", "fp8", "h100-80", 1000, false, 19.03],
  ["N6", "fp8", "h100-80", 5000, false, 77.45],
  ["N6", "fp8", "h100-80", 20000, false, 403.2],
  ["N2b", "bf16", "h100-80", 200, true, 11.96],
  ["N2", "bf16", "h100-80", 1000, false, 27.36],
  ["N6b", "bf16", "h100-80", 5000, false, 128.32],
  ["N6b", "bf16", "h100-80", 20000, false, 637.84],
  ["N3", "fp8", "l40s-48", 1000, false, 44.61],
  ["N3", "bf16", "l40s-48", 1000, false, 80.75],
  ["N6c", "fp8", "l40s-48", 5000, false, 243.92],
  ["N6c", "fp8", "l40s-48", 20000, false, 1299.33],
  ["N4", "bf16", "h200-141", 1000, false, 28.82],
];
export const PUBLISHED_TTFT = PROMPTS.map(([id, dtype, gpu, tokens, fitted, published]) => {
  const g = GPUS.find((x) => x.id === gpu)!;
  const arch = KNOWN_MODELS.find((x) => x.id === "llama-3.1-8b")!;
  const d = stepDevice(g);
  return { id, dtype, gpu: g.name, tokens, fitted, published, ours: prefillTime(arch, dtype, tokens, { ...d, tflops: d.tflops! }).seconds * 1000, url: NIM };
});

// ── how far off ───────────────────────────────────────────────────────────────
export const off = (ours: number, theirs: number) => ours / theirs - 1;
/** The largest miss either way, as a share of the measurement. */
export const worst = (ts: { ours: number; measured: number }[]) => Math.max(...ts.map((t) => Math.abs(off(t.ours, t.measured))));
export const within = (ts: { ours: number; measured: number }[], share: number) => ts.filter((t) => Math.abs(off(t.ours, t.measured)) <= share).length;
