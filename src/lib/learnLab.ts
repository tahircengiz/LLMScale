// Pure, React-free math & simulation engine for the interactive LLM Inference Lab
// (src/pages/LearnPage.tsx). Every architecture figure, memory term, MoE routing
// curve, prefill/decode estimate and GPU fit check comes directly from the
// validated sizing and performance engine (calc.ts, perf.ts, anatomy.ts, gpus.ts,
// models.ts) — no hand-typed lookup tables or fabricated telemetry.

import {
  BYTES_PER_GIB,
  DTYPE_BYTES,
  QUANT_BITS,
  calculate,
  kvBytesPerToken,
  layoutsOn,
  maxConcurrency,
  resolveHeadDim,
  usesMla,
  weightsBytes,
  type CalcResult,
  type Dtype,
  type Layout,
  type ModelArch,
} from "./calc.ts";
import { computeParamDist, type ParamDist } from "./anatomy.ts";
import { GPUS, allReduceMsOf, batchFor, cardsFor, stepDevice, usableGiB, type Gpu } from "./gpus.ts";
import { KNOWN_MODELS, type KnownModel } from "./models.ts";
import { layoutFlags, layoutLabel } from "./parallel.ts";
import {
  ALLREDUCE_MS,
  BANDWIDTH_EFFICIENCY,
  computeTflops,
  decodeCurve,
  decodeStep,
  layoutSpeed,
  paramsReadPerStep,
  prefillFlops,
  prefillTime,
  weightBytesRead,
  type DecodePoint,
  type PrefillEstimate,
} from "./perf.ts";

/** Four real architectural archetypes from KNOWN_MODELS covering Dense+GQA,
 *  Large Dense+GQA, MoE+GQA, and MoE+MLA. */
export const LAB_MODEL_IDS = [
  "llama-3.1-8b",
  "llama-3.3-70b",
  "qwen3-30b-a3b",
  "deepseek-v3",
] as const;

export type LabModelId = (typeof LAB_MODEL_IDS)[number];

/** Four real hardware profiles from GPUS covering consumer discrete, datacenter
 *  HBM3, datacenter HBM3e, and unified LPDDR5X memory — all with published
 *  bandwidth AND dense tensor TFLOPS so prefill and decode both compute cleanly. */
export const LAB_GPU_IDS = [
  "rtx4090-24",
  "h100-80",
  "b200-192",
  "nv-dgxspark-128",
] as const;

export type LabGpuId = (typeof LAB_GPU_IDS)[number];

export const LAB_PRECISIONS = ["bf16", "fp8", "int4"] as const;
export type LabPrecision = (typeof LAB_PRECISIONS)[number];

export const LAB_MODELS: readonly KnownModel[] = LAB_MODEL_IDS.map((id) => {
  const m = KNOWN_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`learnLab: unknown specimen model ${id}`);
  return m;
});

export const LAB_GPUS: readonly Gpu[] = LAB_GPU_IDS.map((id) => {
  const g = GPUS.find((x) => x.id === id);
  if (!g) throw new Error(`learnLab: unknown specimen GPU ${id}`);
  return g;
});

export function labModel(id: LabModelId): KnownModel {
  return LAB_MODELS.find((m) => m.id === id) ?? LAB_MODELS[0];
}

export function labGpu(id: LabGpuId): Gpu {
  return LAB_GPUS.find((g) => g.id === id) ?? LAB_GPUS[1];
}

// ── 1. Tokens & Embeddings ───────────────────────────────────────────────────

export interface ChunkPreview {
  text: string;
  utf8Bytes: number;
  /** Word/punctuation chunks (exact regex split of the input text). */
  chunks: string[];
  /** Simple illustrative subword segmentation: splits long words (>6 codepoints)
   *  into 4-char pieces so readers see how agglutinative words or identifiers
   *  break into multiple pieces. Explicitly NOT a model's exact BPE vocabulary. */
  subwordPieces: string[];
}

export function previewChunks(input: string): ChunkPreview {
  const text = input.slice(0, 240);
  const utf8Bytes = new TextEncoder().encode(text).length;
  const chunks = text.match(/[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) ?? [];
  const subwordPieces: string[] = [];
  for (const ch of chunks) {
    const chars = [...ch];
    if (chars.length <= 6) {
      subwordPieces.push(ch);
    } else {
      for (let i = 0; i < chars.length; i += 4) {
        subwordPieces.push(chars.slice(i, i + 4).join(""));
      }
    }
  }
  return { text, utf8Bytes, chunks, subwordPieces };
}

export interface EmbeddingFootprint {
  vocabSize: number;
  hiddenSize: number;
  tied: boolean;
  /** Parameters in the input embedding table (`vocabSize × hiddenSize`). */
  inputTableParams: number;
  /** Total embedding + lm_head parameters (1× if tied, 2× if untied). */
  totalTableParams: number;
  /** BF16/FP16 size of input + output tables in GiB (tables stay 16-bit in quantized checkpoints). */
  tablesGiB: number;
  /** Size of a single token's residual-stream vector (`hiddenSize × 2` bytes in BF16). */
  tokenVectorBytes: number;
  /** Residual-stream matrix `[seqLen × hiddenSize]` in MiB at BF16. */
  sequenceMatrixMiB: number;
}

export function embeddingFootprint(arch: ModelArch, seqLen: number): EmbeddingFootprint {
  const vocabSize = arch.vocabSize ?? 0;
  const hiddenSize = arch.hiddenSize;
  const tied = Boolean(arch.tieEmbeddings);
  const inputTableParams = vocabSize * hiddenSize;
  const totalTableParams = inputTableParams * (tied ? 1 : 2);
  // Embedding and output head stay 16-bit (2 bytes/param) in BF16, FP8 and INT4 checkpoints (calc.ts).
  const tablesGiB = (totalTableParams * 2) / BYTES_PER_GIB;
  const tokenVectorBytes = hiddenSize * 2;
  const sequenceMatrixMiB = (Math.max(1, seqLen) * tokenVectorBytes) / (1024 ** 2);
  return {
    vocabSize,
    hiddenSize,
    tied,
    inputTableParams,
    totalTableParams,
    tablesGiB,
    tokenVectorBytes,
    sequenceMatrixMiB,
  };
}

// ── 2. Causal Self-Attention & KV Cache ──────────────────────────────────────

export type AttentionVariant = "mha" | "gqa" | "mqa" | "mla";

export interface AttentionComparisonRow {
  variant: AttentionVariant;
  isActual: boolean;
  bytesPerToken: number;
  kvGiB: number;
  /** Reduction ratio relative to full MHA on this same model (`mha / variant`). */
  savingVsMha: number;
}

export function attentionKindOf(arch: ModelArch): AttentionVariant {
  if (usesMla(arch)) return "mla";
  if (arch.numKeyValueHeads === 1) return "mqa";
  if (arch.numKeyValueHeads < arch.numAttentionHeads) return "gqa";
  return "mha";
}

/** Exact number of unmasked causal attention pairs for a sequence of `n` tokens: n(n+1)/2. */
export function causalPairs(n: number): number {
  const k = Math.max(0, Math.floor(n));
  return (k * (k + 1)) / 2;
}

/**
 * Compares the selected model's actual KV cache per token against full MHA,
 * MQA, and DeepSeek-style MLA (kv_lora_rank=512, qk_rope_head_dim=64) on the
 * exact same layer count and head layout, using `calc.ts`'s `kvBytesPerToken`.
 */
export function compareAttentionVariants(
  arch: ModelArch,
  kvDtype: "fp16" | "fp8",
  contextLength: number,
  concurrency: number,
): AttentionComparisonRow[] {
  const actualKind = attentionKindOf(arch);
  const hd = resolveHeadDim(arch);

  const asMha: ModelArch = {
    ...arch,
    numKeyValueHeads: arch.numAttentionHeads,
    headDim: hd,
    kvLoraRank: undefined,
    qkRopeHeadDim: undefined,
    sparseAttn: undefined,
    compressedAttn: undefined,
  };
  const asGqa: ModelArch = {
    ...arch,
    numKeyValueHeads: actualKind === "gqa" ? arch.numKeyValueHeads : Math.max(1, Math.min(8, Math.floor(arch.numAttentionHeads / 4))),
    headDim: hd,
    kvLoraRank: undefined,
    qkRopeHeadDim: undefined,
    sparseAttn: undefined,
    compressedAttn: undefined,
  };
  const asMqa: ModelArch = {
    ...arch,
    numKeyValueHeads: 1,
    headDim: hd,
    kvLoraRank: undefined,
    qkRopeHeadDim: undefined,
    sparseAttn: undefined,
    compressedAttn: undefined,
  };
  const asMla: ModelArch = {
    ...arch,
    kvLoraRank: arch.kvLoraRank ?? 512,
    qkRopeHeadDim: arch.qkRopeHeadDim ?? 64,
    sparseAttn: undefined,
    compressedAttn: undefined,
  };

  const mhaPerTok = kvBytesPerToken(asMha, kvDtype);
  const specs: { variant: AttentionVariant; m: ModelArch }[] = [
    { variant: "mha", m: actualKind === "mha" ? arch : asMha },
    { variant: "gqa", m: actualKind === "gqa" ? arch : asGqa },
    { variant: "mqa", m: actualKind === "mqa" ? arch : asMqa },
    { variant: "mla", m: actualKind === "mla" ? arch : asMla },
  ];

  const tokens = Math.max(1, contextLength) * Math.max(1, concurrency);
  return specs.map(({ variant, m }) => {
    const bytesPerToken = kvBytesPerToken(m, kvDtype);
    return {
      variant,
      isActual: variant === actualKind,
      bytesPerToken,
      kvGiB: (bytesPerToken * tokens) / BYTES_PER_GIB,
      savingVsMha: bytesPerToken > 0 ? mhaPerTok / bytesPerToken : 1,
    };
  });
}

// ── 3. Transformer Stack & MoE Batch Routing ─────────────────────────────────

export interface StackBreakdown {
  layers: number;
  dist: ParamDist;
  isMoE: boolean;
  numExperts: number;
  expertsPerToken: number;
  totalParams: number;
  activePerToken: number;
  /** Expected fraction of routed experts touched by a batch of `batch` tokens:
   *  `1 - (1 - k/E)^batch` (1.0 for dense models). */
  touchedExpertFraction: number;
  /** Expected number of distinct routed experts activated in one batch step. */
  touchedExperts: number;
  /** Exact parameters read in a decode step of `batch` sequences (perf.ts). */
  paramsRead: number;
  /** Share of total model parameters read at `batch` (0..1). */
  paramsReadShare: number;
  /** Weight bytes resident in VRAM (always 100% of experts) vs read per step. */
  residentGiB: number;
  readPerStepGiB: number;
}

export function stackBreakdown(arch: KnownModel, weightDtype: Dtype, batch: number): StackBreakdown {
  const n = Math.max(1, Math.floor(batch));
  const hd = resolveHeadDim(arch);
  const dist = computeParamDist({
    numParams: arch.numParams,
    numLayers: arch.numLayers,
    hidden: arch.hiddenSize,
    attnHeads: arch.numAttentionHeads,
    kvHeads: arch.numKeyValueHeads,
    headDim: hd,
    vocab: arch.vocabSize,
    tieEmbeddings: arch.tieEmbeddings,
    isMoE: arch.isMoE,
    numExperts: arch.numExperts,
    expertsPerTok: arch.expertsPerToken,
  });

  const E = arch.numExperts ?? 0;
  const k = arch.expertsPerToken ?? 0;
  const isMoE = Boolean(arch.isMoE && E > 0 && k > 0);
  const touchedExpertFraction = isMoE ? 1 - Math.pow(1 - k / E, n) : 1;
  const touchedExperts = isMoE ? E * touchedExpertFraction : 0;
  const paramsRead = paramsReadPerStep(arch, n);
  const residentGiB = weightsBytes(arch, weightDtype) / BYTES_PER_GIB;
  const readPerStepGiB = weightBytesRead(arch, weightDtype, n) / BYTES_PER_GIB;

  return {
    layers: arch.numLayers,
    dist,
    isMoE,
    numExperts: E,
    expertsPerToken: k,
    totalParams: arch.numParams,
    activePerToken: arch.activeParams ?? arch.numParams,
    touchedExpertFraction,
    touchedExperts,
    paramsRead,
    paramsReadShare: arch.numParams > 0 ? Math.min(1, paramsRead / arch.numParams) : 1,
    residentGiB,
    readPerStepGiB,
  };
}

// ── 4. Prefill vs Decode (The Memory Wall / Roofline) ────────────────────────

export interface RooflineReport {
  gpusUsed: number;
  fitsOneGpu: boolean;
  /** GPU effective ridge point: `effective TFLOPS / effective bandwidth (TB/s)` = FLOPs/byte. */
  ridgeFlopsPerByte: number;
  prefillFlopsTotal: number;
  prefillBytesRead: number;
  prefillIntensity: number;
  prefill: PrefillEstimate;
  decodeAtBatch: DecodePoint;
  decodeBytesPerStep: number;
  decodeIntensity: number;
  /** KV cache for one sequence of length `promptTokens` at `kvDtype`, in GiB. */
  seqKvGiB: number;
  curve: DecodePoint[];
  /** Batch size where decode first crosses from memory-bound to compute-bound (if within 1..128). */
  crossoverBatch: number | null;
}

export function rooflineReport(
  arch: ModelArch,
  gpu: Gpu,
  weightDtype: Dtype,
  kvDtype: "fp16" | "fp8",
  promptTokens: number,
  batch: number,
): RooflineReport {
  const tokens = Math.max(16, Math.floor(promptTokens));
  const b = Math.max(1, Math.floor(batch));
  const minCards = cardsFor({ arch, weightDtype, kvDtype, contextLength: tokens, concurrency: 1 }, gpu);
  const fitsOneGpu = minCards === 1;
  const gpusUsed = minCards ?? 1;
  const dev = stepDevice(gpu);
  if (!dev.tflops) throw new Error(`learnLab: GPU ${gpu.id} lacks tflops`);

  const peakTflops = computeTflops(dev.tflops, weightDtype, Boolean(arch.mxfp4));
  const effFlopsPerSec = peakTflops * 1e12 * dev.computeEfficiency;
  const effBytesPerSec = dev.bandwidthGBs * 1e9 * BANDWIDTH_EFFICIENCY;
  const ridgeFlopsPerByte = effBytesPerSec > 0 ? effFlopsPerSec / effBytesPerSec : 0;

  const pfFlops = prefillFlops(arch, tokens);
  const pfBytes = weightBytesRead(arch, weightDtype, tokens);
  const pf = prefillTime(arch, weightDtype, tokens, { ...dev, tflops: dev.tflops }, gpusUsed);

  const decInput = { arch, weightDtype, kvDtype, contextLength: tokens };
  const dec = decodeStep(decInput, b, dev, gpusUsed);
  if (!dec) throw new Error(`learnLab: GPU ${gpu.id} lacks bandwidth`);
  const kvPerTok = kvBytesPerToken(arch, kvDtype);
  const decBytes = weightBytesRead(arch, weightDtype, b) + kvPerTok * tokens * b;
  const seqKvGiB = (kvPerTok * tokens) / BYTES_PER_GIB;
  const allActive = arch.activeParams ?? arch.numParams;
  const decFlops = b * 2 * allActive;

  const curve = decodeCurve(decInput, 128, dev, gpusUsed);
  const crossover = curve.find((p) => p.bound === "compute")?.batch ?? null;

  return {
    gpusUsed,
    fitsOneGpu,
    ridgeFlopsPerByte,
    prefillFlopsTotal: pfFlops,
    prefillBytesRead: pfBytes,
    prefillIntensity: pfBytes > 0 ? pfFlops / pfBytes : 0,
    prefill: pf,
    decodeAtBatch: dec,
    decodeBytesPerStep: decBytes,
    decodeIntensity: decBytes > 0 ? decFlops / decBytes : 0,
    seqKvGiB,
    curve,
    crossoverBatch: crossover,
  };
}

// ── 5. Logits, Softmax & Sampling (Exact Numerical Math) ─────────────────────

export interface LogitCandidate {
  token: string;
  logit: number;
}

/** Fixed illustrative 8-token candidate vector used solely to demonstrate exact
 *  softmax, temperature scaling, top-k truncation, nucleus (top-p) cutoff, and
 *  Shannon entropy. Explicitly labelled as illustrative in the UI. */
export const SAMPLE_LOGITS: readonly LogitCandidate[] = [
  { token: "memory", logit: 4.8 },
  { token: "bandwidth", logit: 4.2 },
  { token: "cache", logit: 3.6 },
  { token: "latency", logit: 2.9 },
  { token: "weights", logit: 2.3 },
  { token: "context", logit: 1.7 },
  { token: "tokens", logit: 1.1 },
  { token: "layers", logit: 0.4 },
];

export interface SampledToken {
  token: string;
  logit: number;
  /** Raw softmax probability after temperature scaling, before top-k / top-p. */
  rawProb: number;
  /** Final sampling probability after top-k and top-p filtering & renormalization. */
  finalProb: number;
  kept: boolean;
  droppedBy: "none" | "topk" | "topp";
}

export interface SamplingResult {
  tokens: SampledToken[];
  /** Shannon entropy H = -Σ p log₂(p) of the final distribution, in bits. */
  entropyBits: number;
  /** Effective number of equally likely choices: 2^H. */
  perplexity: number;
  keptCount: number;
}

/**
 * Exact softmax + temperature + top-k + top-p (nucleus) filtering:
 *   1. If T <= 0, greedy argmax assigns 1.0 to the highest logit and 0 to the rest.
 *   2. Otherwise p_i = exp((z_i - max) / T) / Σ exp((z_j - max) / T).
 *   3. Sort descending by probability.
 *   4. Keep the top `topK` tokens.
 *   5. Within those, keep the smallest prefix whose cumulative mass >= `topP`
 *      (always keeping at least the top-1 token).
 *   6. Renormalize kept tokens to sum to 1.0 and compute Shannon entropy & perplexity.
 */
export function evaluateSampling(
  candidates: readonly LogitCandidate[],
  temperature: number,
  topK: number,
  topP: number,
): SamplingResult {
  const k = Math.max(1, Math.min(candidates.length, Math.floor(topK)));
  const pCut = Math.max(0.01, Math.min(1, topP));
  const sorted = [...candidates].sort((a, b) => b.logit - a.logit);

  let raw: number[];
  if (temperature <= 0.001) {
    raw = sorted.map((_, i) => (i === 0 ? 1 : 0));
  } else {
    const maxZ = sorted[0]?.logit ?? 0;
    const exps = sorted.map((c) => Math.exp((c.logit - maxZ) / temperature));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    raw = exps.map((e) => e / sum);
  }

  // Top-k then Top-p (always keep index 0).
  const keptFlags: boolean[] = new Array(sorted.length).fill(false);
  const droppedBy: SampledToken["droppedBy"][] = new Array(sorted.length).fill("none");
  let cum = 0;
  let reachedP = false;
  for (let i = 0; i < sorted.length; i++) {
    if (i >= k) {
      droppedBy[i] = "topk";
      continue;
    }
    if (i === 0 || !reachedP) {
      keptFlags[i] = true;
      cum += raw[i];
      if (cum >= pCut - 1e-12) reachedP = true;
    } else {
      droppedBy[i] = "topp";
    }
  }

  const keptSum = raw.reduce((s, r, i) => s + (keptFlags[i] ? r : 0), 0) || 1;
  const tokens: SampledToken[] = sorted.map((c, i) => ({
    token: c.token,
    logit: c.logit,
    rawProb: raw[i],
    finalProb: keptFlags[i] ? raw[i] / keptSum : 0,
    kept: keptFlags[i],
    droppedBy: droppedBy[i],
  }));

  let entropyBits = 0;
  for (const t of tokens) {
    if (t.finalProb > 0) entropyBits -= t.finalProb * Math.log2(t.finalProb);
  }
  const perplexity = Math.pow(2, entropyBits);
  return {
    tokens,
    entropyBits,
    perplexity,
    keptCount: tokens.filter((t) => t.kept).length,
  };
}

/** Deterministic-friendly categorical draw using a uniform random number u in [0, 1). */
export function drawFromDistribution(tokens: readonly SampledToken[], u: number): string {
  let acc = 0;
  for (const t of tokens) {
    if (t.finalProb <= 0) continue;
    acc += t.finalProb;
    if (u < acc) return t.token;
  }
  return tokens.find((t) => t.kept)?.token ?? tokens[0]?.token ?? "";
}

// ── 6. Quantization & Fitting a GPU ──────────────────────────────────────────

export interface BitFormatSpec {
  dtype: LabPrecision;
  label: string;
  /** Exact effective bits per weight (matches calc.ts DTYPE_BYTES / QUANT_BITS). */
  effectiveBits: number;
  signBits: number;
  expBits: number;
  mantissaBits: number;
  scaleOverheadBits: number;
}

/** Exact IEEE/OCP bit layouts matching calc.ts's DTYPE_BYTES and QUANT_BITS. */
export const BIT_FORMATS: readonly BitFormatSpec[] = [
  { dtype: "bf16", label: "BF16", effectiveBits: DTYPE_BYTES.bf16 * 8, signBits: 1, expBits: 8, mantissaBits: 7, scaleOverheadBits: 0 },
  { dtype: "fp8", label: "FP8 (E4M3)", effectiveBits: QUANT_BITS.fp8 ?? 8, signBits: 1, expBits: 4, mantissaBits: 3, scaleOverheadBits: 0 },
  { dtype: "int4", label: "INT4 (g128)", effectiveBits: QUANT_BITS.int4 ?? 4.25, signBits: 0, expBits: 0, mantissaBits: 4, scaleOverheadBits: 0.25 },
];

export interface FitBudgetReport {
  calc: CalcResult;
  gpuUsableGiB: number;
  fits: boolean;
  /** Fraction of GPU usable memory consumed (can exceed 1.0). */
  utilization: number;
  maxUsers: number;
  minGpus: number | null;
  /** Weights at BF16 vs selected precision to show exact compression ratio. */
  bf16WeightsGiB: number;
  weightCompression: number;
  /** KV cache share of total memory (proves quantization leaves KV untouched). */
  kvShareOfTotal: number;
}

export function fitBudgetReport(
  arch: ModelArch,
  gpu: Gpu,
  weightDtype: LabPrecision,
  kvDtype: "fp16" | "fp8",
  contextLength: number,
  concurrency: number,
): FitBudgetReport {
  const input = {
    arch,
    weightDtype,
    kvDtype,
    contextLength: Math.max(256, Math.floor(contextLength)),
    concurrency: Math.max(1, Math.floor(concurrency)),
    batch: batchFor(gpu),
  };
  const calc = calculate(input);
  const gpuUsableGiB = usableGiB(gpu);
  const fits = calc.totalGiB <= gpuUsableGiB;
  const maxUsers = maxConcurrency(
    { arch, weightDtype, kvDtype, contextLength: input.contextLength, batch: input.batch },
    gpuUsableGiB,
  );
  const minGpus = cardsFor(
    { arch, weightDtype, kvDtype, contextLength: input.contextLength, concurrency: input.concurrency },
    gpu,
  );
  const bf16WeightsGiB = weightsBytes(arch, "bf16") / BYTES_PER_GIB;
  return {
    calc,
    gpuUsableGiB,
    fits,
    utilization: gpuUsableGiB > 0 ? calc.totalGiB / gpuUsableGiB : 0,
    maxUsers,
    minGpus,
    bf16WeightsGiB,
    weightCompression: calc.weightsGiB > 0 ? bf16WeightsGiB / calc.weightsGiB : 1,
    kvShareOfTotal: calc.totalGiB > 0 ? calc.kvCacheGiB / calc.totalGiB : 0,
  };
}

// ── 7. Multi-GPU Parallelism (TP · PP · DP · EP) ─────────────────────────────

export const LAB_GPU_COUNTS = [2, 4, 8] as const;
export type LabGpuCount = (typeof LAB_GPU_COUNTS)[number];

export interface ParallelLayoutRow {
  layout: Layout;
  label: string;
  flags: string;
  perGpuGiB: number;
  fits: boolean;
  maxUsers: number;
  maxContext: number;
  stepMs: number;
  perUserTps: number;
  totalTps: number;
  /** True when KV cache cannot be sharded across TP ranks (MLA latent or TP > KV heads). */
  kvReplicated: boolean;
}

export interface ParallelismReport {
  gpus: LabGpuCount;
  gpuUsableGiB: number;
  /** Exact per-call all-reduce latency for this GPU's interconnect (gpus.ts). */
  allReducePerCallMs: number;
  /** Two all-reduces per layer per decode step under TP > 1 (perf.ts, stepFloorMs). */
  tpSyncPerStepMs: number;
  isFastLink: boolean;
  layouts: ParallelLayoutRow[];
  best: ParallelLayoutRow | null;
}

export function parallelismReport(
  arch: ModelArch,
  gpu: Gpu,
  weightDtype: LabPrecision,
  kvDtype: "fp16" | "fp8",
  contextLength: number,
  concurrency: number,
  gpus: LabGpuCount,
): ParallelismReport {
  const input = {
    arch,
    weightDtype,
    kvDtype,
    contextLength: Math.max(256, Math.floor(contextLength)),
    concurrency: Math.max(1, Math.floor(concurrency)),
    batch: batchFor(gpu),
  };
  const gpuUsableGiB = usableGiB(gpu);
  const allReducePerCallMs = allReduceMsOf(gpu);
  const tpSyncPerStepMs = arch.numLayers * 2 * allReducePerCallMs;
  const speed = layoutSpeed(input, stepDevice(gpu));
  const fits = layoutsOn(input, gpuUsableGiB, gpus, speed);
  const layouts: ParallelLayoutRow[] = fits.map((f) => {
    const stepMs = f.stepMs ?? Infinity;
    const perUserTps = Number.isFinite(stepMs) && stepMs > 0 ? 1000 / stepMs : 0;
    return {
      layout: f.layout,
      label: layoutLabel(f.layout),
      flags: layoutFlags(f.layout),
      perGpuGiB: f.layout.perGpuGiB,
      fits: f.fits,
      maxUsers: f.maxUsers,
      maxContext: f.maxContext,
      stepMs,
      perUserTps,
      totalTps: perUserTps * input.concurrency,
      kvReplicated: f.layout.tp > 1 && (usesMla(arch) || f.layout.tp > arch.numKeyValueHeads),
    };
  });
  return {
    gpus,
    gpuUsableGiB,
    allReducePerCallMs,
    tpSyncPerStepMs,
    isFastLink: allReducePerCallMs <= ALLREDUCE_MS + 1e-6,
    layouts,
    best: layouts.find((r) => r.fits) ?? null,
  };
}
