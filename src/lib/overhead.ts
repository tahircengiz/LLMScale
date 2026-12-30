// What a serving engine keeps on each GPU besides the weights and the KV cache.
//
// vLLM 0.36.0 fills each GPU in this order (vllm/v1/worker/gpu_worker.py):
//   - the weights;
//   - what the runtime keeps once loaded: workspaces, input buffers, a 4-byte
//     value per vocabulary entry for each of max_num_seqs sequences, and NCCL's
//     buffers when the model is split across GPUs;
//   - the peak of one profiling pass: a forward pass over max_num_batched_tokens
//     tokens, then sampling (vllm/v1/worker/gpu/model_runner.py, profile_run;
//     vllm/utils/mem_utils.py);
//   - the CUDA graphs it captures for decode batches up to min(2 × max_num_seqs, 512);
//   - and whatever is left becomes KV cache, less a margin.
// Up to 0.33 that margin was a fixed share: vLLM budgeted 0.92 of the card before it
// allocated the cache. Since 0.34 the cache is extensible on CUDA and ROCm: vLLM
// starts the engine, warms it up, captures the graphs, measures what is free and
// sizes the cache from that (vllm/v1/worker/extensible_kv_cache.py,
// measure_kv_cache_bytes). The default share is the whole card, and what stays free
// is the CUDA context, the peak of a step, and a margin of 0.75 × that peak, at
// least 1 GiB (2 on ROCm). Each GPU of a tensor-parallel group repeats all of this
// for its shard, so the overhead is counted once per GPU, not once per model.
//
// The coefficients come from starting 0.36.0 on an RTX 4070 Ti on 2026-12-30
// (scripts/fixtures/vllm/1230-*.txt, checked by scripts/test-vllmlog.ts; method in
// docs/olcum-vllm-0.36-2026-12-30.md): dense, MoE, hybrid and multimodal models, at
// the serve defaults of a card under 70 GiB and of one above, and with 16 sequences.
// A log from 0.35 or before is read with what the same models kept under 0.31.0 in
// October 2026 (OverheadRules).
//
// React-free: calc.ts and vllm.ts size with it, and the tests run it.

import type { ModelArch } from "./calc.ts";

const GiB = 1024 ** 3;

/** vLLM 0.36.0's default --gpu-memory-utilization where the KV cache is extensible,
 *  on CUDA and ROCm (CacheConfig.resolved_gpu_memory_utilization). */
export const VLLM_UTIL = 1;
/** Its default where the cache is sized from an estimate instead, and everywhere up
 *  to 0.33 (CacheConfig.DEFAULT_GPU_MEMORY_UTILIZATION). Also the share planned with
 *  on a machine whose GPU uses the system's memory: vLLM's own advice is to go below
 *  1.0 there, since the operating system needs some of it. */
export const VLLM_UTIL_ESTIMATED = 0.92;
/** What the extensible cache leaves free beside a step's peak: at least this much on
 *  CUDA and on ROCm, or this fraction of the peak (KV_CACHE_MARGIN_FLOOR_BYTES and
 *  KV_CACHE_MARGIN_FRACTION). */
export const MARGIN_FLOOR_GIB = { cuda: 1, rocm: 2 } as const;
export const MARGIN_FRACTION = 0.75;
/** The process's CUDA context, on the card before vLLM reads the free memory. What
 *  published vLLM logs show on Linux: 0.52 GiB on an H100 and an H200, 0.49 on an L40S
 *  (docs/audit-2026-10-15/vllm-loglari.md). Under WSL2 our RTX 4070 Ti gave 0.19. */
export const CONTEXT_GIB = 0.5;

/** The batch vLLM profiles with: max_num_batched_tokens and max_num_seqs, and the
 *  largest decode batch it captures a CUDA graph for. */
export interface BatchShape {
  tokens: number;
  seqs: number;
  /** 512, or 1024 on datacenter Blackwell (vllm/config/vllm.py). */
  graphCap?: number;
  /** How the card's sparse-MLA kernels store a DeepSeek row and its indexer key
   *  (calc.ts, dsaBytes and v4Bytes): "sm100" on B200/B300, "sm120" on RTX 50, RTX
   *  PRO Blackwell and DGX Spark, "sm80" on A100, "cdna4" on MI350 and MI355X;
   *  Hopper and the rest otherwise. */
  sparseMla?: "sm80" | "sm100" | "sm120" | "cdna4";
  /** Set where vLLM sizes the KV cache from measured memory (see the top of this
   *  file): the margin's floor, and what a share below 1.0 already leaves free on the
   *  card. Unset, the share is the whole budget, as up to vLLM 0.33. */
  extensible?: {
    floorGiB: number;
    slackGiB?: number;
    /** What the card held before vLLM started, where a log says: the CUDA context and
     *  other programs. CONTEXT_GIB when unset. */
    contextGiB?: number;
  };
  /** What a log's own release keeps; 0.36.0's when unset. */
  rules?: OverheadRules;
  /** The kernel vLLM 0.36.0 runs MXFP4 experts with here, which sets how it pads
   *  them (calc.ts, mxfp4Pad): FlashInfer TRT-LLM on B200/B300, the Triton kernels
   *  on Hopper, Marlin on Turing to Ada and on SM120 Blackwell, ROCm's on AMD. */
  mxfp4?: "trtllm" | "triton" | "marlin" | "rocm";
  /** The GPU uses the machine's own memory (DGX Spark, Strix Halo, Apple): what vLLM
   *  keeps in the server's memory takes the same room (calc.ts, hostTableBytes). */
  unified?: true;
}

/** `vllm serve`'s defaults for a card of this much memory (EngineArgs in
 *  vllm/engine/arg_utils.py): bigger cards batch more, and an A100 and a DGX Spark
 *  stay at the small defaults whatever their memory. */
export function vllmBatch(cardGiB: number, name = ""): BatchShape {
  const graphCap = /\b(g?b[23]00)\b/i.test(name) ? 1024 : 512;
  const sparseMla = sparseMlaFamily(name);
  const mxfp4 = mxfp4Kernel(name);
  const unified = /\bApple\b|Ryzen AI|DGX Spark|GB10\b|Jetson/i.test(name);
  // vLLM runs on neither Apple's nor Intel's GPUs here, so they get no margin of its.
  const floorGiB = /\b(apple|intel|arc)\b/i.test(name) ? undefined : mxfp4 === "rocm" || /Ryzen AI/i.test(name) ? MARGIN_FLOOR_GIB.rocm : MARGIN_FLOOR_GIB.cuda;
  const shape = (tokens: number, seqs: number): BatchShape => ({
    tokens, seqs, graphCap, ...(floorGiB ? { extensible: { floorGiB } } : {}), ...(sparseMla ? { sparseMla } : {}), ...(mxfp4 ? { mxfp4 } : {}), ...(unified ? { unified } : {}),
  });
  if (cardGiB >= 160) return shape(16384, 1024);
  if (cardGiB >= 70 && !/a100|DGX Spark|GB10\b/i.test(name)) return shape(8192, 1024);
  return shape(2048, 256);
}

/** The batch with what --gpu-memory-utilization `share` leaves free on a card of
 *  `cardGiB`, which the extensible cache's margin comes out of first. */
export function withShare(batch: BatchShape, cardGiB: number, share: number): BatchShape {
  if (!batch.extensible || !(share < 1)) return batch;
  return { ...batch, extensible: { ...batch.extensible, slackGiB: (1 - share) * cardGiB } };
}

/** The families whose sparse-MLA kernels store a DeepSeek cache their own way:
 *  datacenter Blackwell (SM100), and the GeForce, RTX PRO and GB10 parts (SM120;
 *  vllm/model_executor/layers/attention/mla_attention.py); Ampere's A100 for V4.1
 *  (vllm/models/deepseek_v41/nvidia/specialized_decode/ampere); and AMD's CDNA4 for
 *  V4 (vllm/platforms/rocm.py, _maybe_default_dsv4_mxfp4_indexer). */
export function sparseMlaFamily(name: string): BatchShape["sparseMla"] {
  if (/\b(g?b[23]00)\b/i.test(name)) return "sm100";
  if (/\bRTX 50\d0|RTX PRO \d{4} Blackwell|GB10\b|DGX Spark/i.test(name)) return "sm120";
  if (/\bA100\b/i.test(name)) return "sm80";
  if (/\bMI35\d/i.test(name)) return "cdna4";
  return undefined;
}

/** Which MXFP4 MoE kernel vLLM 0.36.0 picks for gpt-oss on a card, by its name
 *  (fused_moe/oracle/mxfp4.py, _get_priority_backends_for_gpt_oss and each kernel's
 *  device check): TRT-LLM on SM100, Triton on SM90 (behind Marlin on SM120), and
 *  Marlin on every other NVIDIA card from SM75. Apple and Intel run no vLLM CUDA. */
export function mxfp4Kernel(name: string): BatchShape["mxfp4"] {
  if (!name) return undefined;
  if (/\b(g?b[23]00)\b/i.test(name)) return "trtllm";
  if (/\b(h100|h200|gh200|h800|h20)\b/i.test(name)) return "triton";
  if (/\b(amd|mi\d{3}x?|radeon)\b/i.test(name)) return "rocm";
  if (/\b(apple|intel|arc)\b/i.test(name)) return undefined;
  return "marlin";
}

/** With no card chosen: an NVIDIA card under 70 GiB. */
export const SMALL_CARD_BATCH: BatchShape = { tokens: 2048, seqs: 256, extensible: { floorGiB: MARGIN_FLOOR_GIB.cuda } };

/** Bytes the vision encoder's profiling pass takes per patch per unit of its width.
 *  vLLM runs the encoder on as many of the largest items as its encoder budget holds
 *  before it profiles the language model (gpu/model_runner.py, profile_run;
 *  encoder_budget.py), and keeps the larger of the two peaks. Fitted to 0.36.0 on the
 *  RTX 4070 Ti: Qwen2.5-VL-3B, one 65,536-patch video, peaked at 2.13 GiB whichever
 *  sampler ran beside it (27 bytes); Gemma 3 4B, eight 4,096-patch images, at 0.86 (24).
 *  Under 0.31.0 the same runs were fitted as 24 bytes on top of the text side. */
export const VISION_BYTES = 26;

/** What changed between the two releases measured. */
export interface OverheadRules {
  /** Bytes per logit of the profiling pass's sampler run, one row per sequence. */
  logitBytes: number;
  /** Which text-only models hold a copy of their embedding table at the peak. */
  tableCopy: "all" | "transformers";
  /** What the allocator keeps reserved beyond the peak once vLLM has warmed up. */
  reserveGiB: number;
  /** Bytes the vision encoder's profiling pass takes per patch per unit of its width,
   *  and whether that comes on top of the text side's peak or replaces it when larger. */
  vision: { bytes: number; onTop: boolean };
  /** CUDA graphs at a 512-sequence capture: a fixed part, and per layer, and per
   *  layer per hidden unit in bytes. */
  graphs: { fixedGiB: number; layerGiB: number; layerHiddenBytes: number };
}
/** 0.36.0. Its profile samples twice, the second time through every sampling option
 *  (gpu/model_runner.py, _dummy_sampler_run). On NVIDIA that runs FlashInfer's
 *  top-k/top-p kernels, which vLLM's Docker image ships and
 *  VLLM_USE_FLASHINFER_SAMPLER turns on by default: the peak came to 14 bytes a
 *  logit. Models vLLM runs through its Transformers backend still held the table
 *  (ModelArch.transformersBackend); the ones with code of their own no longer did. */
export const OVERHEAD_RULES: OverheadRules = {
  logitBytes: 14, tableCopy: "transformers", reserveGiB: 0.1,
  vision: { bytes: VISION_BYTES, onTop: false }, graphs: { fixedGiB: 0.1, layerGiB: 0.01, layerHiddenBytes: 0 },
};
/** 0.36.0 without those kernels (a pip install before `vllm download-kernels`, and
 *  ROCm, where it was not measured): the 16-bit logits and a 32-bit copy, 6 bytes. */
export const OVERHEAD_RULES_PLAIN_SAMPLER: OverheadRules = { ...OVERHEAD_RULES, logitBytes: 6 };
/** 0.31.0: one sampler pass on 16-bit logits, and the table's copy in all fourteen
 *  text-only startups where it outweighed the forward pass. */
const OVERHEAD_RULES_031: OverheadRules = {
  logitBytes: 2, tableCopy: "all", reserveGiB: 0,
  vision: { bytes: 24, onTop: true }, graphs: { fixedGiB: 0.18, layerGiB: 0, layerHiddenBytes: 2048 },
};
/** The rules of the release a log came from. Only 0.31.0 and 0.36.0 were measured: the
 *  ones between are read as 0.31.0. The current ones when the log does not say.
 *  `flashinfer` false: the log says the sampler runs without FlashInfer. */
export function overheadRulesOf(version?: string, flashinfer = true): OverheadRules {
  const minor = /^v?0\.(\d+)/.exec(version ?? "")?.[1];
  return minor !== undefined && Number(minor) < 36 ? OVERHEAD_RULES_031 : flashinfer ? OVERHEAD_RULES : OVERHEAD_RULES_PLAIN_SAMPLER;
}

export interface GpuOverhead {
  runtimeGiB: number;
  /** The profiling pass's peak, the vision encoder's included. */
  activationGiB: number;
  /** What the vision encoder adds to it: what --skip-mm-profiling leaves out. */
  visionGiB: number;
  graphsGiB: number;
  /** What the extensible cache leaves free beyond the peak, the CUDA context
   *  included; 0 where the share below 1.0 covers it. */
  marginGiB: number;
  totalGiB: number;
}

/** What the runtime keeps beyond the weights before its per-sequence buffers:
 *  measured 0.06 to 0.2 GiB. */
export const RUNTIME_GIB = 0.15;
/** Bytes per sequence per vocabulary entry the runtime keeps for sampling. */
export const SAMPLER_BYTES = 4;
/** NCCL's buffers when the model is split. Not measured here (one GPU); NCCL's
 *  defaults and vLLM's all-reduce buffers put them near half a GiB. */
export const COMM_GIB = 0.5;
/** Bytes a token holds in the feed-forward block at the profiling peak, per
 *  element of its width. */
export const FORWARD_BYTES = 8;
/** CUDA graphs: what stays whatever is captured. The rest grows with the largest
 *  capture (OverheadRules.graphs). */
const GRAPH_BASE_GIB = 0.07;

/** What the encoder's profiling pass takes on one GPU, in bytes. The budget is the
 *  larger of max_num_batched_tokens and one item, filled with whole items. */
function visionPeak(arch: ModelArch, batch: BatchShape, n: number, bytes: number): number {
  const v = arch.vision;
  if (!v || !(v.tokens > 0) || !(v.patches > 0) || !(v.hidden > 0)) return 0;
  const items = Math.max(1, Math.floor(Math.max(batch.tokens, v.tokens) / v.tokens));
  return (bytes * items * v.patches * v.hidden) / n;
}

/** Width of the feed-forward work one token does: the dense block, or the experts
 *  it is routed to. */
function ffnWidth(arch: ModelArch): number {
  const dense = arch.intermediateSize ?? 4 * arch.hiddenSize;
  if (arch.numExperts && arch.expertsPerToken) {
    const expert = arch.moeIntermediateSize ?? dense;
    return Math.max(dense, arch.expertsPerToken * expert);
  }
  return dense;
}

/** What vLLM keeps on ONE GPU besides the weights and the KV cache, for a model
 *  split across `tp` GPUs. */
export function overheadPerGpu(arch: ModelArch, batch: BatchShape = SMALL_CARD_BATCH, tp = 1): GpuOverhead {
  const n = Math.max(1, tp);
  const vocab = arch.vocabSize ?? 32000;
  // Sampling works on the whole vocabulary on every GPU, so this part does not split.
  const runtime = RUNTIME_GIB + (SAMPLER_BYTES * batch.seqs * vocab) / GiB + (n > 1 ? COMM_GIB : 0);
  const rules = batch.rules ?? (batch.extensible?.floorGiB === MARGIN_FLOOR_GIB.rocm ? OVERHEAD_RULES_PLAIN_SAMPLER : OVERHEAD_RULES);
  // The profiling pass peaks in the largest of three places, not all of them: the
  // feed-forward block, which grows with the batched tokens and splits across the
  // group; the sampler's logits, one row per sequence, gathered whole on every GPU;
  // and, for some text-only models, a copy of the vocabulary × hidden embedding table
  // in 16-bit, split like the table (OverheadRules.tableCopy). A multimodal model never
  // held it: its compiled language model takes the embeddings ready-made
  // (inputs_embeds, gpu/model_runner.py). Loading the compiled graph from vLLM's cache
  // left every peak as it was. A multimodal model's encoder is profiled too (C4).
  const forward = (FORWARD_BYTES * batch.tokens * ffnWidth(arch)) / n;
  const logits = rules.logitBytes * Math.min(batch.tokens, batch.seqs) * vocab;
  const table = !arch.vision && (rules.tableCopy === "all" || arch.transformersBackend) ? (2 * vocab * arch.hiddenSize) / n : 0;
  // A MoE layer's fused kernels also hold, for every token and expert it is routed
  // to, the gate-up output, its activation and the down output before the sum, in
  // 16-bit (fused_moe): measured as 0.1 to 0.9 GiB more on four MoE startups.
  // Mixtral and gpt-oss give the expert width as intermediate_size.
  const expertWidth = arch.moeIntermediateSize ?? (arch.numExperts ? arch.intermediateSize : undefined);
  const k = arch.numExperts && arch.expertsPerToken && expertWidth ? arch.expertsPerToken : 0;
  const routed = k ? 2 * batch.tokens * k * ((3 * expertWidth!) / n + arch.hiddenSize) : 0;
  const text = (Math.max(forward, logits, table) + routed) / GiB;
  const encoder = visionPeak(arch, batch, n, rules.vision.bytes) / GiB;
  const vision = rules.vision.onTop ? encoder : Math.max(0, encoder - text);
  const activation = text + vision + (batch.extensible ? rules.reserveGiB : 0);
  const capture = Math.min(2 * batch.seqs, batch.graphCap ?? 512) / 512;
  const graphs =
    GRAPH_BASE_GIB + capture * (rules.graphs.fixedGiB + rules.graphs.layerGiB * arch.numLayers + (rules.graphs.layerHiddenBytes * arch.numLayers * arch.hiddenSize) / GiB);
  // min(share × total, total − context − margin), written as an addition to what the
  // share's budget holds: a share that leaves more than that free adds nothing.
  const ext = batch.extensible;
  const margin = ext ? Math.max(0, (ext.contextGiB ?? CONTEXT_GIB) + Math.max(ext.floorGiB, MARGIN_FRACTION * activation) - (ext.slackGiB ?? 0)) : 0;
  return { runtimeGiB: runtime, activationGiB: activation, visionGiB: vision, graphsGiB: graphs, marginGiB: margin, totalGiB: runtime + activation + graphs + margin };
}
