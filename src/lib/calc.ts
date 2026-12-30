// Core VRAM sizing engine.
// All math is pure and React-free so it can be unit-tested with `node calc.ts`.

import { COMM_GIB, overheadPerGpu, SMALL_CARD_BATCH, type BatchShape } from "./overhead.ts";
import { tpValid } from "./parallel.ts";

export type Dtype = "fp32" | "fp16" | "bf16" | "fp8" | "int8" | "int4";

/** Bytes per parameter / element for each precision. */
export const DTYPE_BYTES: Record<Dtype, number> = {
  fp32: 4,
  fp16: 2,
  bf16: 2,
  fp8: 1,
  int8: 1,
  int4: 0.5,
};

export const DTYPE_LABELS: Record<Dtype, string> = {
  fp32: "FP32 (4 bytes)",
  fp16: "FP16 (2 bytes)",
  bf16: "BF16 (2 bytes)",
  fp8: "FP8 (1 byte)",
  int8: "INT8 / Q8 (1 byte)",
  int4: "INT4 / Q4 (~0.53 byte)",
};

/** Bytes in one GiB (2^30). We size everything in GiB and compare against
 * GPU nominal capacity treated as GiB, which matches how the community's
 * VRAM calculators behave. */
export const BYTES_PER_GIB = 1024 ** 3;

export interface ModelArch {
  /** Total parameter count (for MoE: TOTAL params, not active). */
  numParams: number;
  /** num_hidden_layers */
  numLayers: number;
  hiddenSize: number;
  /** num_attention_heads */
  numAttentionHeads: number;
  /** num_key_value_heads (GQA/MQA). Equals numAttentionHeads for plain MHA. */
  numKeyValueHeads: number;
  /** Explicit head_dim if the config provides one; otherwise derived. */
  headDim?: number;
  vocabSize?: number;
  /** max_position_embeddings */
  maxContext?: number;
  /** intermediate_size — the FFN width. Only used by the fine-tuning model, which
   *  needs it to size adapters on the MLP projections; ratios to hiddenSize run
   *  from ~2.7x to ~5.3x across families, so guessing it is not good enough. */
  intermediateSize?: number;
  /** Parameters a token passes through: a MoE's routed few, and for any model
   *  the total less what follows (perf.ts reads it; VRAM uses the total). */
  activeParams?: number;
  /** Parameters in layers only speculative decoding runs (DeepSeek's MTP, V4's
   *  DSpark draft, Qwen3.5's MTP): part of numParams, but vLLM does not load them
   *  unless a speculative config asks, so the weights leave them out (moe.ts). */
  specParams?: number;
  /** Parameters in lookup tables a token reads a few rows of (Qwen4Exp's n-gram
   *  embeddings, DeepSeek V4.1's Engram, Gemma's per-layer embeddings): held, not
   *  read per step. */
  lookupParams?: number;
  /** vLLM keeps those tables in the server's memory, not on the GPUs (moe.ts). */
  lookupOnHost?: boolean;
  /**
   * Multi-head latent attention (DeepSeek V2/V3 and friends). When both are
   * present the KV cache is NOT the usual per-head tensor pair: MLA caches one
   * compressed latent per token per layer, shared across every head, so the
   * head count drops out of the formula entirely.
   *  - kvLoraRank    = config `kv_lora_rank`     (d_c, the compression dim)
   *  - qkRopeHeadDim = config `qk_rope_head_dim` (d_h^R, the decoupled RoPE key)
   */
  kvLoraRank?: number;
  qkRopeHeadDim?: number;
  /** DeepSeek V4's compressed attention (config `compress_ratios`). Every layer
   *  keeps its last `window` tokens; on top of that `csa` layers keep one entry per
   *  4 tokens, each with an `indexDim`-wide indexer key, and `hca` layers one entry
   *  per 128. The entry is one `headDim`-wide vector serving as key and value. A CSA
   *  query reads the `topk` entries its indexer picks (config `index_topk`, 512).
   *  DeepSeek V4.1 has no CSA or HCA layers: its compressed caches are `shared`,
   *  and a pipeline stage may start only at one of the `cuts` layers (ppAllowed). */
  compressedAttn?: { csa: number; hca: number; window: number; indexDim: number; topk?: number; shared?: SharedCompressed[]; cuts?: number[] };
  /** DeepSeek Sparse Attention (V3.2, GLM-5; config `index_topk`). Beside MLA's
   *  latent, `indexLayers` layers keep an `indexDim`-wide indexer key for every
   *  token — every `kpool` tokens where GLM-5.3-Flash pools them — and a query
   *  reads only the `topk` tokens the indexer picks. */
  sparseAttn?: { topk: number; indexDim: number; indexLayers: number; kpool?: number };
  /** Config keys that shape the cache in ways the sizing does not model yet
   *  (layers.ts, unmodelledCacheKeys). The figures for such a model are approximate. */
  unmodelled?: string[];
  /** Not the model's architecture: a generic stand-in of its parameter count, used
   *  when no config could be read (hf.ts, placeholderArch). Pages say so. */
  placeholder?: boolean;
  /** vLLM 0.36.0 will not load this model (vllmSupport.ts): the class it would
   *  load, the last release that served it, or `linear` for Nemotron NAS blocks
   *  its model code cannot build. The figures still show, beside a warning. */
  notInVllm?: { arch: string; until?: string; linear?: boolean };
  /** The class the repository's own code runs it with, when that code is its runtime
   *  and the model neither generates nor embeds (hf.ts, ownRuntime): vllm-sr/d3-ultra's
   *  modeling_d3.D3Model. The figures follow vLLM serving a text generator; the pages
   *  say so beside them. */
  ownRuntime?: string;
  /** vLLM 0.36.0 runs it as an encoder and keeps no KV cache for it (vllmSupport.ts,
   *  encoderOnly): BERT, RoBERTa and their kin, and decoders made bidirectional.
   *  What bounds its requests is then max_num_seqs. */
  encoderOnly?: boolean;
  /** vLLM 0.36.0 has no code of its own for it and runs it through Hugging Face
   *  Transformers (vllmSupport.ts, transformersBackend), which holds more memory
   *  while it profiles (overhead.ts). */
  transformersBackend?: boolean;
  /** Layers that keep a KV cache, when not all of them do: hybrids keep a fixed
   *  state in their linear-attention or Mamba layers instead (layers.ts). */
  attnLayers?: number;
  /** Of the cache-keeping layers, how many keep only the last `slidingWindow`
   *  tokens (Gemma 2 and 3, gpt-oss). */
  slidingLayers?: number;
  slidingWindow?: number;
  /** Width of a value head where it differs from a key head's (headDim): MiMo-V2
   *  keeps keys of 192 and values of 128. vLLM sizes a page by both (head_size_v). */
  vHeadDim?: number;
  /** Llama 3.2 Vision's cross-attention layers: they keep one image's `tokens`
   *  keys and values whatever the context (layers.ts, crossAttention). */
  crossAttn?: { layers: number; tokens: number };
  /** The full-attention layers' own key-value shape, where it differs from the
   *  sliding layers' (numKeyValueHeads × headDim): Gemma 4 widens its global
   *  layers' heads to `global_head_dim` and, with `attention_k_eq_v`, keeps
   *  `num_global_key_value_heads` of them (vllm/transformers_utils/configs/gemma4.py). */
  globalAttn?: { kvHeads: number; headDim: number };
  /** The fixed state a hybrid keeps per sequence, in bytes, whatever the context,
   *  and how many linear-attention or Mamba layers keep it. */
  stateBytesPerSeq?: number;
  stateLayers?: number;
  /** Routed experts per MoE layer and how many each token goes through: how much
   *  of a MoE a batch reads per step depends on both (perf.ts). */
  numExperts?: number;
  expertsPerToken?: number;
  /** One expert's feed-forward width (moe_intermediate_size): what a routed token
   *  works through, where intermediateSize is the dense layers' (overhead.ts). */
  moeIntermediateSize?: number;
  /** Whether the input embedding and the output head are one matrix. */
  tieEmbeddings?: boolean;
  /** A checkpoint that ships quantized: its precision and the bytes its weight
   *  files hold. Read from the repository, it is exact where a per-parameter
   *  estimate is not (hf.ts). `spec`: the bytes of the files that hold only the
   *  speculative-decoding layers (RedHatAI's Qwen3.5 and Qwen3.8 FP8 put them in an
   *  mtp.safetensors of their own), which vLLM leaves out. */
  shipped?: { dtype: Dtype; bytes: number; spec?: number };
  /** The routed experts ship as MXFP4 (quant_method mxfp4, gpt-oss): only they are
   *  4-bit, attention, router and embeddings stay 16-bit, and vLLM pads the expert
   *  matrices to its kernel's tile on each card (mxfp4Pad). */
  mxfp4?: boolean;
  /** The vision encoder of a multimodal model, as vLLM profiles it: the patches of
   *  one image (or video) of the largest size it accepts, the language-model tokens
   *  they become, and the encoder's width (overhead.ts, visionPeak). */
  vision?: { patches: number; tokens: number; hidden: number };
}

/** DeepSeek V4.1's compressed caches of one `ratio` (1 or 2 tokens an entry; config
 *  `compress_ratios`, `kv_source_layer_ids`, `index_source_layer_ids`): `sources`
 *  layers keep one, `keys` of them an indexer key beside it, and `readers` layers
 *  read it, `indexers` of them scoring its keys. */
export interface SharedCompressed {
  ratio: number;
  sources: number;
  keys: number;
  readers: number;
  indexers: number;
}

/** Does this architecture cache a compressed latent instead of K and V tensors? */
export function usesMla(arch: ModelArch): boolean {
  // A positional part of 0 is still MLA: GLM-5.3-Flash caches its 512-wide latent
  // with no RoPE key, and read as per-head attention its cache came out 16x too large.
  return !!arch.kvLoraRank && typeof arch.qkRopeHeadDim === "number" && arch.qkRopeHeadDim >= 0;
}

/** Does it keep an indexer key beside MLA's latent and read only the top-k tokens? */
export function usesDsa(arch: ModelArch): boolean {
  return usesMla(arch) && !!arch.sparseAttn && arch.sparseAttn.topk > 0;
}

/** Does it keep DeepSeek V4's compressed caches instead of one entry per token? */
export function usesCompressedAttn(arch: ModelArch): boolean {
  const c = arch.compressedAttn;
  return !!c && (c.csa + c.hca > 0 || !!c.shared?.length) && c.window > 0;
}

export interface CalcInput {
  arch: ModelArch;
  /** Quantization of the weights. */
  weightDtype: Dtype;
  /** KV cache precision (often fp16/bf16, fp8 with some engines). */
  kvDtype: Dtype;
  /** Tokens per sequence held in cache (prompt + generated). */
  contextLength: number;
  /** Number of concurrent sequences / batch size. */
  concurrency: number;
  /** The batch the engine profiles with on the target card, which sets the
   *  activation peak (overhead.ts). Defaults to vLLM's for a card under 70 GiB. */
  batch?: BatchShape;
  /** GPUs the model is split across by tensor parallelism. Each one holds its
   *  share of the weights and the cache and repeats the overhead. Default 1. */
  gpus?: number;
}

export interface CalcResult {
  /** The weights across the GPUs as vLLM loads them on the card the batch is for:
   *  the checkpoint, plus the tile padding of MXFP4 experts (mxfp4Pad), less the
   *  lookup tables it keeps in the server's memory. */
  weightsGiB: number;
  /** Those tables, where there are any: one copy a server, in no GPU figure here. */
  hostGiB?: number;
  /** Total KV cache reserved across every GPU in the deployment (includes replicated
   *  cache where TP exceeds KV heads, and full MLA / compressed latents per GPU). */
  kvCacheGiB: number;
  /** KV cache for a single sequence at the given context. */
  kvPerSeqGiB: number;
  kvPerTokenBytes: number;
  /** Per GPU: the peak of the engine's profiling forward pass. */
  activationsGiB: number;
  /** Per GPU: what the runtime keeps (workspaces, communication buffers) and the
   *  CUDA graphs. */
  runtimeGiB: number;
  /** Of runtimeGiB, what vLLM leaves free on the GPU (overhead.ts, marginGiB). */
  marginGiB: number;
  /** GPUs the figures are for, and the batch the overhead was sized at. */
  gpus: number;
  batch: BatchShape;
  /** One GPU's load: its share of the weights and the cache, plus the overhead. */
  perGpuGiB: number;
  /** The whole deployment: weights + KV cache + the overhead on every GPU. */
  totalGiB: number;
  headDim: number;
  /** DeepSeek V4: of one request's cache, the compressed part that grows with the
   *  context and the window and compressor state sized for the tokens in flight;
   *  `shared` for V4.1, whose compressed part sits in its source layers. */
  compressed?: { growGiB: number; fixedGiB: number; inFlight: number; window: number; shared?: boolean };
}

export function resolveHeadDim(arch: ModelArch): number {
  if (arch.headDim && arch.headDim > 0) return arch.headDim;
  return Math.floor(arch.hiddenSize / arch.numAttentionHeads);
}

/** Bits a quantized weight takes with its scales: 4-bit formats keep a 16-bit
 *  scale (and zero) per group of 128, or an 8-bit scale per block of 32 (MXFP4),
 *  both about 4.25 bits. 8-bit formats carry per-channel or per-block scales. */
export const QUANT_BITS: Partial<Record<Dtype, number>> = { int4: 4.25, int8: 8, fp8: 8 };

/** Weight memory at a precision, without the layers only speculative decoding
 *  runs. A checkpoint that ships at that precision is
 *  sized by its files. Otherwise a quantized precision covers the transformer
 *  layers only: the embedding and the output head stay 16-bit, as AWQ, GPTQ,
 *  FP8-dynamic and NVFP4 checkpoints keep them. Checked against real checkpoints
 *  in scripts/test-calc.ts — Qwen3-8B-FP8-dynamic is 8.79 GiB on disk and here. */
export function weightsBytes(arch: ModelArch, dtype: Dtype): number {
  // vLLM leaves the speculative-decoding layers out unless asked for them (C6).
  const spec = specOf(arch);
  const params = arch.numParams - spec;
  if (arch.shipped && arch.shipped.dtype === dtype) {
    const s = arch.shipped;
    if (!spec) return s.bytes;
    // The speculative layers' own file, where there is one: its fc and norms stay
    // 16-bit beside block-FP8 matrices, so the parameters' average byte did not
    // fit it. Qwen3.8-27B-FP8 loads 30,389,664,704 bytes, its files less mtp.safetensors;
    // the share by parameters had put 45.8 MB more.
    if (s.spec && s.spec > 0 && s.spec < s.bytes) return s.bytes - s.spec;
    return s.bytes * (params / arch.numParams);
  }
  // MXFP4 leaves everything but the routed experts in 16-bit (gpt-oss: attention,
  // router, embeddings), which counted 4-bit put gpt-oss-120b 1.3 GiB light.
  if (arch.mxfp4 && dtype === "int4") {
    const experts = expertParams(arch);
    if (experts > 0) return (experts * QUANT_BITS.int4!) / 8 + (params - experts) * 2;
  }
  const bits = QUANT_BITS[dtype];
  if (bits && arch.vocabSize && arch.hiddenSize) {
    const embed = arch.vocabSize * arch.hiddenSize * (arch.tieEmbeddings ? 1 : 2);
    if (embed < params) return ((params - embed) * bits) / 8 + embed * 2;
  }
  return params * DTYPE_BYTES[dtype];
}

/** KV cache bytes ONE layer keeps for ONE token. For DeepSeek Sparse Attention,
 *  the latent's row only: kvBytesPerToken adds the indexer keys. */
export function kvBytesPerLayerToken(arch: ModelArch, kvDtype: Dtype): number {
  if (usesDsa(arch)) return dsaBytes(arch, kvDtype).row;
  // MLA caches a single compressed latent per token per layer — (d_c + d_h^R) —
  // shared across all heads, so neither the head count nor the head dim appears.
  // DeepSeek-V2 §2.1.3: "KV cache per token is (d_c + d_h^R)·l". Applying the
  // ordinary formula to these models overstates the cache badly: DeepSeek-V3 came
  // out 25x too large — 13.34 GiB at 8k context where the true figure is 0.54.
  if (usesMla(arch)) return (arch.kvLoraRank! + arch.qkRopeHeadDim!) * DTYPE_BYTES[kvDtype];
  // DeepSeek V4: one raw token in a layer's window, a single vector for K and V.
  if (usesCompressedAttn(arch)) return v4Bytes(arch, kvDtype).entry;
  // One tensor for K and one for V, each numKeyValueHeads heads wide.
  const hd = resolveHeadDim(arch);
  return arch.numKeyValueHeads * (hd + (arch.vHeadDim ?? hd)) * DTYPE_BYTES[kvDtype];
}

/** The same for a full-attention layer, which in Gemma 4 has a shape of its own
 *  (ModelArch.globalAttn). Gemma 4's `attention_k_eq_v` loads one projection into
 *  both K and V, but vLLM still caches the two (gemma4.py). */
export function kvBytesPerFullLayerToken(arch: ModelArch, kvDtype: Dtype): number {
  const g = arch.globalAttn;
  if (!g || usesMla(arch) || usesCompressedAttn(arch)) return kvBytesPerLayerToken(arch, kvDtype);
  return 2 * g.kvHeads * g.headDim * DTYPE_BYTES[kvDtype];
}

/** Layers that keep a cache, split by kind: full attention, sliding window. None in
 *  an encoder, so every KV figure below comes out 0 for it. */
function attnCounts(arch: ModelArch): { full: number; sliding: number } {
  if (arch.encoderOnly) return { full: 0, sliding: 0 };
  const attn = arch.attnLayers ?? arch.numLayers;
  const sliding = arch.slidingWindow ? Math.min(arch.slidingLayers ?? 0, attn) : 0;
  return { full: attn - sliding, sliding };
}

/** KV cache bytes for ONE token of ONE sequence, across every layer that keeps a
 *  cache: what a token costs while the context is shorter than any window. For
 *  DeepSeek V4, what each further token adds to a long context: a quarter of an
 *  entry and its indexer key in every CSA layer, a 128th of one in every HCA layer;
 *  for V4.1, its share of an entry and a key in every source. */
export function kvBytesPerToken(arch: ModelArch, kvDtype: Dtype): number {
  if (usesCompressedAttn(arch)) {
    const c = arch.compressedAttn!;
    const b = v4Bytes(arch, kvDtype);
    if (c.shared) return c.shared.reduce((sum, g) => sum + (g.sources * b.entry + g.keys * b.index) / g.ratio, 0);
    return (c.csa * (b.entry + b.index)) / CSA_RATIO + (c.hca * b.entry) / HCA_RATIO;
  }
  if (usesDsa(arch)) return dsaBytesPerToken(arch, kvDtype);
  const n = attnCounts(arch);
  return n.full * kvBytesPerFullLayerToken(arch, kvDtype) + n.sliding * kvBytesPerLayerToken(arch, kvDtype);
}

/**
 * DeepSeek Sparse Attention (DeepSeek-V3.2, GLM-5) as vLLM 0.36.0 caches it
 * (vllm/models/deepseek_v32/attention.py; MLAAttention.get_kv_cache_spec in
 * vllm/model_executor/layers/attention/mla_attention.py; DeepseekV32IndexerCache in
 * vllm/model_executor/models/deepseek_v2.py). Every layer keeps MLA's latent, and
 * every layer with an indexer one key per token beside it:
 *   - the latent at 16-bit is (kv_lora_rank + qk_rope_head_dim) values, 1,152 bytes;
 *     at --kv-cache-dtype fp8 FlashMLA's sparse kernel reads it as its "FP8 with
 *     scale" row, 656 bytes: 512 fp8 NoPE values, an fp32 scale per 128 of them and
 *     the 64 RoPE values in bf16 (FlashMLA README at ba89a34; vLLM's fp8_ds_mla);
 *   - the indexer key is fp8 with an fp32 scale per 128 values, 132 bytes, at any
 *     --kv-cache-dtype.
 * Both are full-attention specs with the same 64-token block (FlashMLA's sparse
 * kernel block), so vLLM puts them in one KV cache group and pads neither page
 * (UniformTypeKVCacheSpecs in vllm/v1/kv_cache_interface.py). The card changes the
 * row (dsaBytes): B200 and B300 run an fp8 cache through FlashInfer's sparse kernel,
 * which keeps the latent in the plain 576 bytes, and the SM120 parts (RTX 50, RTX
 * PRO Blackwell) store the 656-byte row even when the cache is left 16-bit — read
 * as 16-bit there, the cache came out 63% large.
 * Counting the latent alone made DeepSeek-V3.2's cache 10% too small at 16-bit and
 * 27% too small at fp8.
 */
const DSA_BLOCK = 64;

function dsaBytes(arch: ModelArch, kvDtype: Dtype, family?: SparseMlaFamily) {
  const s = arch.sparseAttn!;
  const nope = arch.kvLoraRank!;
  const rope = arch.qkRopeHeadDim!;
  const packed = DTYPE_BYTES[kvDtype] < 2;
  // The card decides the row (_canonicalize_sparse_mla_kv_cache_dtype): an SM120
  // card stores fp8_ds_mla even for a 16-bit cache, an SM100 card a plain fp8 row
  // for an fp8 one, Hopper's FlashMLA fp8_ds_mla for fp8.
  const dsMla = family === "sm120" || (packed && family !== "sm100");
  const row = dsMla ? nope + Math.ceil(nope / 128) * 4 + rope * 2 : (nope + rope) * DTYPE_BYTES[kvDtype];
  return { row, index: s.indexDim + Math.ceil(s.indexDim / 128) * 4 };
}

/** The card family a sparse-MLA row depends on (overhead.ts, BatchShape.sparseMla). */
export type SparseMlaFamily = NonNullable<BatchShape["sparseMla"]>;

/** A DSA model's cache for one token on a card of `family`: the latent row in
 *  every attention layer and the indexer key in every indexing one, pooled where
 *  GLM-5.3-Flash pools them. A hybrid keeps both in its attention layers only. */
function dsaBytesPerToken(arch: ModelArch, kvDtype: Dtype, family?: SparseMlaFamily): number {
  const b = dsaBytes(arch, kvDtype, family);
  const layers = arch.attnLayers ?? arch.numLayers;
  return layers * b.row + (Math.min(arch.sparseAttn!.indexLayers, layers) * b.index) / (arch.sparseAttn!.kpool ?? 1);
}

/**
 * GLM-5.3-Flash as vLLM 0.36.0 lays it out (vllm/models/glm5next/common and
 * _get_packed_kv_cache_groups in vllm/v1/core/kv_cache_planning.py): DSA in its 11
 * attention layers, with one indexer key per `kpool` (4) tokens and a one-block
 * tail of raw keys (KpoolTailSpec), and KDA in the other 34, each keeping a state
 * of 4.1 MiB, float32 for the most part. The state is padded to the MLA layers'
 * page, so a block grows until an MLA page holds one: 4,352 tokens at 16-bit
 * (Platform._align_hybrid_block_size, in multiples of 128 under MLA), fewer as
 * tensor parallelism splits the state. Every block of the pool spans all MLA and
 * indexer pages; a request takes the context's blocks, the tail's one and three for
 * each group of KDA layers (as many groups as it takes to fit them in the MLA
 * slots; KvRules.states). undefined for a
 * DSA model without such a state (DeepSeek-V3.2, GLM-5).
 */
function dsaHybridLayout(arch: ModelArch, kvDtype: Dtype, tp: number, family?: SparseMlaFamily, rules: KvRules = KV_RULES) {
  const stateLayers = arch.stateBytesPerSeq ? arch.stateLayers ?? 0 : 0;
  if (!stateLayers) return undefined;
  const s = arch.sparseAttn!;
  const b = dsaBytes(arch, kvDtype, family);
  const layers = arch.attnLayers ?? arch.numLayers;
  const kpool = s.kpool ?? 1;
  const state = arch.stateBytesPerSeq! / stateLayers / Math.max(1, tp);
  const block = Math.max(DSA_BLOCK, Math.ceil(state / b.row / 128) * 128);
  const perBlock = layers * block * b.row + Math.min(s.indexLayers, layers) * (block / kpool) * b.index;
  return { block, perBlock, extra: (kpool > 1 ? 1 : 0) + rules.states * Math.ceil(stateLayers / layers) };
}

/**
 * DeepSeek V4 as vLLM 0.36.0 caches it (vllm/models/deepseek_v4/attention.py,
 * compressor.py, vllm/v1/attention/backends/mla/sparse_swa.py). One cached vector
 * serves as key and value, and a layer keeps up to three caches of them:
 *   - every layer, its last `window` (128) tokens as they are;
 *   - a CSA layer, one entry per 4 tokens, and beside each a 128-wide indexer key
 *     that picks which entries a query reads; an HCA layer, one entry per 128.
 * While a group of tokens is being folded into one entry, the compressor keeps the
 * group's projections and scores in fp32. The compressed caches are cut in blocks
 * of 256 tokens; the window and the compressor state are sliding windows, which
 * vLLM sizes for every token in flight as well (kvReservedPerSeq below).
 * At --kv-cache-dtype fp8, the default and on NVIDIA the only layout, an entry is
 * DeepSeek's fp8_ds_mla row: 448 fp8 values, the 64 positional ones kept in bf16
 * and a scale per 64 values, 584 bytes, with each page padded to 576 bytes. A
 * 16-bit cache keeps the 512 values plain. The indexer key is fp8 with an fp32
 * scale, 132 bytes, whatever the cache dtype. Treating every layer as keeping every
 * token made DeepSeek-V4-Flash's cache 11x too large at 256k tokens.
 *
 * DeepSeek V4.1 (vllm/models/deepseek_v41/attention.py, compressor.py) keeps the
 * window in 32-token blocks, and a compressed cache in its kv-source layers only:
 * one entry per 1 or 2 tokens, with the indexer key beside it in the same 256-token
 * blocks, which every compressed layer above the source reads. A ratio-2 source's
 * compressor keeps one block of 8 fp32 rows per request (CircularBufferSpec); a
 * ratio-1 source has none. SM100 cards and the A100 write V4.1's own record, 512 fp8
 * values and 16 scales in 512-byte pages; the others V4's. The indexer key is MXFP4,
 * 68 bytes instead of 132, for V4.1 on an A100 and for V4 on AMD's CDNA4. Read as V4, every V4.1 layer came
 * out a sliding window and the cache did not grow with the context.
 */
const CSA_RATIO = 4;
const HCA_RATIO = 128;
/** Entries a CSA query reads when the config does not say (DeepSeek-V4-Flash's index_topk). */
const V4_TOPK = 512;
/** --block-size the V4 recipe serves with: tokens per block of every compressed cache. */
const V4_BLOCK = 256;
/** Tokens per block of the window cache, and of the CSA and HCA compressor states. */
const V4_SWA_BLOCK = 64;
const V4_CSA_STATE_BLOCK = 4;
const V4_HCA_STATE_BLOCK = 8;
/** V4.1: tokens per block of the window cache, and rows of a compressor's ring
 *  without speculative decoding (max(8, the next power of two)). */
const V41_SWA_BLOCK = 32;
const V41_RING_ROWS = 8;

function v4Bytes(arch: ModelArch, kvDtype: Dtype, family?: SparseMlaFamily) {
  const hd = resolveHeadDim(arch);
  const rope = arch.qkRopeHeadDim ?? 64;
  const packed = DTYPE_BYTES[kvDtype] < 2;
  const nope = hd - rope;
  // V4.1's record on SM100 and SM80 (_use_v41_mxfp8_kv_record): every value fp8, a scale per 32.
  const v41 = !!arch.compressedAttn?.shared;
  const v41Record = packed && v41 && (family === "sm100" || family === "sm80");
  const mxfp4Index = v41 ? family === "sm80" : family === "cdna4";
  const entry = v41Record ? hd + hd / 32 : packed ? nope + rope * 2 + Math.ceil(nope / 64 / 8) * 8 : hd * DTYPE_BYTES[kvDtype];
  const indexDim = arch.compressedAttn?.indexDim ?? 128;
  const align = packed && !v41Record ? 576 : 512;
  return {
    entry,
    // Two values a byte and a scale per 32, or fp8 with an fp32 scale per 128.
    index: mxfp4Index ? indexDim / 2 + indexDim / 32 : indexDim + Math.ceil(indexDim / 128) * 4,
    page: (bytes: number) => Math.ceil(bytes / align) * align,
    // fp32 projection and score per token; a CSA compressor keeps two overlapping groups.
    csaState: 2 * 2 * hd * 4,
    indexState: 2 * 2 * indexDim * 4,
    hcaState: 2 * hd * 4,
    // V4.1: a projection and a score in fp32 per row of a ratio-2 compressor's ring.
    ringRow: 2 * hd * 4,
  };
}

/** What ONE V4 request holds back in vLLM at `contextLength`, in two parts: the
 *  compressed caches, which grow with the context, and the window and compressor
 *  state, which vLLM sizes for `window − 1` tokens plus two batches in flight
 *  (SlidingWindowSpec.max_admission_blocks_per_request). */
function v4Reserved(arch: ModelArch, kvDtype: Dtype, contextLength: number, batchTokens: number, family?: SparseMlaFamily) {
  const c = arch.compressedAttn!;
  const b = v4Bytes(arch, kvDtype, family);
  const blocks = Math.ceil(contextLength / V4_BLOCK);
  const slide = (window: number, block: number) =>
    Math.ceil(Math.min(window - 1 + 2 * batchTokens, contextLength) / block) + 1;
  if (c.shared) {
    let perBlock = 0;
    let rings = 0;
    for (const g of c.shared) {
      perBlock += g.sources * b.page((V4_BLOCK / g.ratio) * b.entry) + g.keys * b.page((V4_BLOCK / g.ratio) * b.index);
      if (g.ratio > 1) rings += g.sources * V41_RING_ROWS * b.ringRow;
    }
    const fixed = arch.numLayers * slide(c.window, V41_SWA_BLOCK) * b.page(V41_SWA_BLOCK * b.entry) + rings;
    return { grow: blocks * perBlock, fixed, perBlock };
  }
  const perBlock =
    c.csa * (b.page((V4_BLOCK / CSA_RATIO) * b.entry) + b.page((V4_BLOCK / CSA_RATIO) * b.index)) +
    c.hca * b.page((V4_BLOCK / HCA_RATIO) * b.entry);
  const csaWindow = 2 * CSA_RATIO;
  const fixed =
    arch.numLayers * slide(c.window, V4_SWA_BLOCK) * b.page(V4_SWA_BLOCK * b.entry) +
    c.csa * slide(csaWindow, V4_CSA_STATE_BLOCK) *
      (b.page(V4_CSA_STATE_BLOCK * b.csaState) + b.page(V4_CSA_STATE_BLOCK * b.indexState)) +
    c.hca * slide(HCA_RATIO, V4_HCA_STATE_BLOCK) * b.page(V4_HCA_STATE_BLOCK * b.hcaState);
  return { grow: blocks * perBlock, fixed, perBlock };
}

/** KV cache and fixed state ONE sequence holds at a context length: full-attention
 *  layers keep every token, sliding layers at most their window, and a hybrid's
 *  linear-attention or Mamba layers a fixed state. */
export function kvBytesPerSeq(arch: ModelArch, kvDtype: Dtype, contextLength: number): number {
  if (usesCompressedAttn(arch)) {
    const c = arch.compressedAttn!;
    const b = v4Bytes(arch, kvDtype);
    const at = (n: number) => Math.min(contextLength, n);
    if (c.shared) {
      return c.shared.reduce((sum, g) => sum +
        Math.floor(contextLength / g.ratio) * (g.sources * b.entry + g.keys * b.index) +
        (g.ratio > 1 ? g.sources * at(g.ratio) * b.ringRow : 0), arch.numLayers * at(c.window) * b.entry);
    }
    return (
      arch.numLayers * at(c.window) * b.entry +
      c.csa * Math.floor(contextLength / CSA_RATIO) * (b.entry + b.index) +
      c.hca * Math.floor(contextLength / HCA_RATIO) * b.entry +
      c.csa * at(2 * CSA_RATIO) * (b.csaState + b.indexState) +
      c.hca * at(HCA_RATIO) * b.hcaState
    );
  }
  if (usesDsa(arch)) return kvBytesPerToken(arch, kvDtype) * contextLength + (arch.stateBytesPerSeq ?? 0);
  const n = attnCounts(arch);
  const windowed = n.sliding * Math.min(contextLength, arch.slidingWindow ?? contextLength);
  const cross = arch.crossAttn ? arch.crossAttn.layers * arch.crossAttn.tokens : 0;
  return (
    kvBytesPerFullLayerToken(arch, kvDtype) * (n.full * contextLength + cross) +
    kvBytesPerLayerToken(arch, kvDtype) * windowed +
    (arch.stateBytesPerSeq ?? 0)
  );
}

/** KV cache bytes ONE decode step reads for ONE sequence: all a sequence holds
 *  (kvBytesPerSeq), except in a model that reads sparsely. DeepSeek Sparse Attention
 *  reads every indexer key and the `topk` latents the indexer picks. DeepSeek V4
 *  reads every layer's window and every HCA entry, and in a CSA layer every indexer
 *  key and the `topk` entries picked from the compressed context, all of them while
 *  there are no more (vLLM 0.36.0, vllm/models/deepseek_v4/attention.py). A V4
 *  compressor's working state is read once per group it folds, so it is left out.
 *  V4.1 reads every layer's window, in each reader the `topk` entries picked from
 *  its source's cache, and in each indexer all of that source's keys: the later
 *  indexers mask their scores to the candidate blocks the first one picked, which
 *  is counted here as no saving. */
export function kvBytesReadPerStep(arch: ModelArch, kvDtype: Dtype, contextLength: number): number {
  if (usesDsa(arch)) {
    const s = arch.sparseAttn!;
    const b = dsaBytes(arch, kvDtype);
    const layers = arch.attnLayers ?? arch.numLayers;
    return layers * Math.min(contextLength, s.topk) * b.row + (Math.min(s.indexLayers, layers) * contextLength * b.index) / (s.kpool ?? 1) +
      (arch.stateBytesPerSeq ?? 0);
  }
  if (usesCompressedAttn(arch)) {
    const c = arch.compressedAttn!;
    const b = v4Bytes(arch, kvDtype);
    if (c.shared) {
      return c.shared.reduce((sum, g) => {
        const entries = Math.floor(contextLength / g.ratio);
        return sum + g.readers * Math.min(entries, c.topk ?? V4_TOPK) * b.entry + g.indexers * entries * b.index;
      }, arch.numLayers * Math.min(contextLength, c.window) * b.entry);
    }
    const csaEntries = Math.floor(contextLength / CSA_RATIO);
    return (
      arch.numLayers * Math.min(contextLength, c.window) * b.entry +
      c.csa * (Math.min(csaEntries, c.topk ?? V4_TOPK) * b.entry + csaEntries * b.index) +
      c.hca * Math.floor(contextLength / HCA_RATIO) * b.entry
    );
  }
  return kvBytesPerSeq(arch, kvDtype, contextLength);
}

/** KV cache and state bytes ONE GPU of a `tp`-wide tensor-parallel group reads
 *  in one decode step for ONE sequence. Unlike weights, attention cache splits
 *  only as far as each layer kind has key-value heads (and MLA / DeepSeek V4
 *  compressed latents are replicated whole on every GPU), while recurrent
 *  linear-attention / Mamba states split across all `tp` GPUs (matching kvLayout). */
export function kvBytesReadPerStepOnGpu(arch: ModelArch, kvDtype: Dtype, contextLength: number, tp = 1): number {
  const n = Math.max(1, tp);
  if (n === 1) return kvBytesReadPerStep(arch, kvDtype, contextLength);
  if (usesDsa(arch) || usesCompressedAttn(arch) || usesMla(arch)) {
    const state = usesCompressedAttn(arch) ? 0 : (arch.stateBytesPerSeq ?? 0);
    return (kvBytesReadPerStep(arch, kvDtype, contextLength) - state) + state / n;
  }
  const counts = attnCounts(arch);
  const share = headShare(arch.numKeyValueHeads, n);
  const fullShare = arch.globalAttn ? headShare(arch.globalAttn.kvHeads, n) : share;
  const windowed = counts.sliding * Math.min(contextLength, arch.slidingWindow ?? contextLength);
  const cross = arch.crossAttn ? arch.crossAttn.layers * arch.crossAttn.tokens : 0;
  return (
    kvBytesPerFullLayerToken(arch, kvDtype) * (counts.full * contextLength + cross) * fullShare +
    kvBytesPerLayerToken(arch, kvDtype) * windowed * share +
    (arch.stateBytesPerSeq ?? 0) / n
  );
}

/** How many ways the KV cache splits across `gpus`: by key-value head, so a model
 *  with fewer KV heads than GPUs replicates them, and MLA's single latent per token
 *  is held whole on every GPU (vLLM shards attention by head; the latent has none).
 *  A model whose layers differ in head count (Gemma 4) splits each kind its own
 *  way: kvReservedPerSeq takes the tensor-parallel size and sizes one GPU's share. */
export function kvSplit(arch: ModelArch, gpus: number): number {
  if (usesMla(arch) || usesCompressedAttn(arch)) return 1;
  return Math.max(1, Math.min(gpus, arch.numKeyValueHeads || gpus));
}

/** One GPU's share of a cache with `heads` key-value heads over `tp` GPUs. */
function headShare(heads: number, tp: number): number {
  return 1 / Math.max(1, Math.min(tp, heads || tp));
}

/** The parts of vLLM's cache layout that changed between releases. */
export interface KvRules {
  /** Tokens per KV block (CacheConfig.DEFAULT_BLOCK_SIZE). */
  block: number;
  /** State blocks a request holds in each group of a hybrid's Mamba or
   *  linear-attention layers under prefix caching: the state it reads, the one it
   *  writes, and since 0.32 one a prefill leaves at a block boundary
   *  (MambaManager.max_allocated_blocks_per_request). */
  states: number;
}
/** vLLM 0.36.0's, which every estimate uses. */
export const KV_RULES: KvRules = { block: 64, states: 3 };
/** The rules of the release a log came from: 64-token blocks arrived in 0.34, the
 *  prefill's state block in 0.32. The current ones when the log does not say. */
export function kvRulesOf(version?: string): KvRules {
  const minor = /^v?0\.(\d+)/.exec(version ?? "")?.[1];
  if (minor === undefined) return KV_RULES;
  return { block: Number(minor) >= 34 ? 64 : 16, states: Number(minor) >= 32 ? 3 : 2 };
}

/**
 * How vLLM 0.36.0 lays out a model's cache on one GPU of a `tp`-wide group: the
 * page every layer's block takes, and for each kind of layer — full attention,
 * sliding window, fixed state — how many tokens a block holds and how many equal
 * groups the kind is cut into.
 *   - A hybrid's attention block grows until its page holds a state
 *     (Platform._align_hybrid_block_size; to a multiple of 128 tokens under MLA).
 *   - Kinds whose page is smaller then scale their block until the pages are equal,
 *     or pad the page when it does not divide; a state's page is padded
 *     (unify_kv_cache_spec_page_size in vllm/v1/core/kv_cache_planning.py). Gemma 4's
 *     global layers, 4 heads of 512 against 16 of 256, take 128-token blocks.
 *   - The fewest layers of any kind set the group size, unless the kinds are close
 *     in size (_get_kv_cache_groups_uniform_page_size).
 */
function kvLayout(arch: ModelArch, kvDtype: Dtype, tp = 1, rules: KvRules = KV_RULES) {
  const n = attnCounts(arch);
  const mla = usesMla(arch);
  const share = mla ? 1 : headShare(arch.numKeyValueHeads, tp);
  const slidingTok = kvBytesPerLayerToken(arch, kvDtype) * share;
  const fullTok = kvBytesPerFullLayerToken(arch, kvDtype) * (mla || !arch.globalAttn ? share : headShare(arch.globalAttn.kvHeads, tp));
  const stateLayers = arch.stateBytesPerSeq ? arch.stateLayers ?? 0 : 0;
  // A state splits by its own heads, which vLLM shards across every GPU of the
  // group, past the KV heads (divide(num_v_heads, tp) and the like in
  // MambaStateShapeCalculator, vllm/model_executor/layers/mamba/mamba_utils.py). Split
  // by the KV heads instead, Qwen3.5-397B's state at TP 8 came out 4x what each GPU
  // holds, and a request at 8k tokens 81% too large. A Mamba2 layer with one group
  // copies its group to every GPU, a few KiB this leaves out.
  const statePerLayer = stateLayers ? arch.stateBytesPerSeq! / stateLayers / Math.max(1, tp) : 0;
  const baseTok = n.full ? fullTok : slidingTok;
  const align = mla ? 128 : rules.block;
  const base = statePerLayer > 0 && baseTok > 0 ? Math.ceil(statePerLayer / baseTok / align) * align : rules.block;
  const attn = [
    { layers: n.full, tok: fullTok, sliding: false },
    { layers: n.sliding, tok: slidingTok, sliding: true },
  ].filter((k) => k.layers > 0);
  const page = Math.max(statePerLayer, ...attn.map((k) => base * k.tok));
  const counts = [...attn.map((k) => k.layers), stateLayers].filter((x) => x > 0);
  if (!counts.length || !(page > 0)) return null;
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  const group = hi < lo * 1.5 ? hi : lo;
  const groups = (x: number) => Math.ceil(x / group);
  const kinds = attn.map((k) => {
    const own = base * k.tok;
    // A page that divides the largest grows its block; one that does not is padded.
    const ratio = page / own;
    const block = Math.abs(ratio - Math.round(ratio)) < 1e-9 ? base * Math.round(ratio) : base;
    return { sliding: k.sliding, block, groups: groups(k.layers) };
  });
  return { page, group, kinds, state: groups(stateLayers), fullTok };
}

/**
 * KV cache and state vLLM 0.36.0 holds back for ONE request at `contextLength`,
 * on one GPU of a `tp`-wide tensor-parallel group (the whole cache at the default
 * 1): the bound it sizes its pool and admits requests by
 * (max_admission_blocks_per_request and max_allocated_blocks_per_request in
 * vllm/v1/core/single_type_kv_cache_manager.py). It is more
 * than the cache attention reads (kvBytesPerSeq) in three ways:
 *   - a sliding layer keeps window − 1 tokens plus every token in flight, two
 *     batches of max_num_batched_tokens under async scheduling, plus one block;
 *   - a Mamba or linear-attention layer keeps three state blocks under prefix
 *     caching (KvRules.states), and the attention layers' blocks grow to the state's page;
 *   - each kind of layer is cut into groups of equal size, the last one padded.
 * Checked against vLLM 0.31.0's own figures, by that release's rules, for Gemma 3 1B (51.0× vs 51.02×) and
 * Granite 4.0-H Micro (23.2× vs 23.21×) in scripts/test-vllmlog.ts.
 */
export function kvReservedPerSeq(arch: ModelArch, kvDtype: Dtype, contextLength: number, batchTokens = 2048, tp = 1, family?: SparseMlaFamily, rules: KvRules = KV_RULES): number {
  if (usesCompressedAttn(arch)) {
    const r = v4Reserved(arch, kvDtype, contextLength, batchTokens, family);
    return r.grow + r.fixed;
  }
  if (usesDsa(arch)) {
    const h = dsaHybridLayout(arch, kvDtype, tp, family, rules);
    if (h) return (Math.ceil(contextLength / h.block) + h.extra) * h.perBlock;
    return Math.ceil(contextLength / DSA_BLOCK) * DSA_BLOCK * dsaBytesPerToken(arch, kvDtype, family);
  }
  const l = kvLayout(arch, kvDtype, tp, rules);
  if (!l) return 0;
  let blocks = l.state * rules.states;
  for (const k of l.kinds) {
    const tokens = k.sliding ? Math.min(arch.slidingWindow! - 1 + 2 * batchTokens, contextLength) : contextLength;
    blocks += k.groups * (Math.ceil(tokens / k.block) + (k.sliding ? 1 : 0));
  }
  // mllama's cross-attention layers hold one image, in blocks of their own.
  const x = arch.crossAttn;
  const cross = x ? x.layers * Math.ceil(x.tokens / rules.block) * rules.block * l.fullTok : 0;
  return blocks * l.group * l.page + cross;
}

/** A load as it runs, not at its limit: what an average request sends and gets
 *  back, and how much of every prompt is the same (a system prompt, few-shot
 *  examples) and so cached once. */
export interface TypicalLoad {
  promptTokens: number;
  outputTokens: number;
  sharedPrefix: number;
}

/** Tokens an average request holds while it is served: its prompt and, since
 *  requests are at different points of their replies, half its reply. */
export function tokensInUse(load: TypicalLoad, contextLength: number): number {
  return Math.max(1, Math.min(contextLength, Math.round(load.promptTokens + load.outputTokens / 2)));
}

/** The part of a request's cache prefix caching shares: the full-attention
 *  layers' whole blocks of the common prefix. Sliding layers keep only their
 *  window and a hybrid's state is per request, so neither is shared. */
export function kvSharedPrefix(arch: ModelArch, kvDtype: Dtype, prefixTokens: number, tp = 1, family?: SparseMlaFamily): number {
  // DeepSeek V4 shares its compressed caches' whole 256-token blocks.
  if (usesCompressedAttn(arch)) return Math.floor(Math.max(0, prefixTokens) / V4_BLOCK) * v4Reserved(arch, kvDtype, 1, 1, family).perBlock;
  if (usesDsa(arch)) {
    const h = dsaHybridLayout(arch, kvDtype, tp, family);
    if (h) return Math.floor(Math.max(0, prefixTokens) / h.block) * h.perBlock;
    return Math.floor(Math.max(0, prefixTokens) / DSA_BLOCK) * DSA_BLOCK * dsaBytesPerToken(arch, kvDtype, family);
  }
  const l = kvLayout(arch, kvDtype, tp);
  const full = l?.kinds.find((k) => !k.sliding);
  if (!l || !full) return 0;
  return full.groups * Math.floor(Math.max(0, prefixTokens) / full.block) * l.group * l.page;
}

/**
 * How many requests one GPU (or each of a tensor-parallel group) serves at once
 * under a typical load. vLLM hands out KV blocks as tokens arrive, so what bounds
 * concurrency in practice is the cache requests actually hold, not the
 * full-context reservation its "Maximum concurrency" line reports; and a shared
 * prefix sits in the pool once. max_num_seqs caps it either way.
 */
export function typicalConcurrency(
  input: Omit<CalcInput, "concurrency">,
  usableGiB: number,
  load: TypicalLoad,
): { users: number; inUse: number; capped: boolean } {
  const inUse = tokensInUse(load, input.contextLength);
  const tp = input.gpus ?? 1;
  const room = kvRoom(input, usableGiB);
  const batch = input.batch ?? SMALL_CARD_BATCH;
  const per = kvReservedPerSeq(input.arch, input.kvDtype, inUse, batch.tokens, tp, batch.sparseMla);
  const shared = Math.min(kvSharedPrefix(input.arch, input.kvDtype, Math.min(load.sharedPrefix, inUse), tp, batch.sparseMla), per);
  if (room > 0 && input.arch.encoderOnly) return { users: batch.seqs, inUse, capped: true };
  if (room <= 0 || !(per > 0) || room < shared) return { users: 0, inUse, capped: false };
  // The shared blocks sit in the pool once; each request adds the rest of its own.
  const unique = per - shared;
  const fit = unique > 0 ? Math.floor((room - shared) / unique) : batch.seqs;
  const users = Math.max(0, Math.min(fit, batch.seqs));
  return { users, inUse, capped: fit > batch.seqs };
}

export function calculate(input: CalcInput): CalcResult {
  const { arch, weightDtype, kvDtype, contextLength, concurrency } = input;
  const gpus = Math.max(1, input.gpus ?? 1);

  const headDim = resolveHeadDim(arch);
  const kvPerToken = kvBytesPerToken(arch, kvDtype);
  // Sized as vLLM reserves it, at the batch it profiles with.
  const { tokens, sparseMla } = input.batch ?? SMALL_CARD_BATCH;
  const kvPerSeq = kvReservedPerSeq(arch, kvDtype, contextLength, tokens, 1, sparseMla);

  const o = overheadPerGpu(arch, input.batch, gpus);
  // Each GPU holds its share of every request's cache: its key-value heads, or a
  // replica of one where a kind of layer has fewer heads than GPUs (and a full
  // copy of MLA / V4 compressed latents). Cluster KV & total reflect every GPU's
  // actual allocation so totalGiB === gpus * perGpuGiB holds strictly.
  const kvPerGpu = (gpus > 1 ? kvReservedPerSeq(arch, kvDtype, contextLength, tokens, gpus, sparseMla) : kvPerSeq) * concurrency;
  const kvCluster = kvPerGpu * gpus;
  // The weights as vLLM loads them on this card: the files, and MXFP4 experts padded.
  const held = weightsOnGpu(arch, weightDtype, gpus, input.batch) * gpus;
  const perGpu = (held / gpus + kvPerGpu) / BYTES_PER_GIB + o.totalGiB;
  const host = hostTableBytes(arch, weightDtype, input.batch);

  const result: CalcResult = {
    weightsGiB: held / BYTES_PER_GIB,
    ...(host > 0 ? { hostGiB: host / BYTES_PER_GIB } : {}),
    kvCacheGiB: kvCluster / BYTES_PER_GIB,
    kvPerSeqGiB: kvPerSeq / BYTES_PER_GIB,
    kvPerTokenBytes: kvPerToken,
    activationsGiB: o.activationGiB,
    runtimeGiB: o.runtimeGiB + o.graphsGiB + o.marginGiB,
    marginGiB: o.marginGiB,
    gpus,
    batch: input.batch ?? SMALL_CARD_BATCH,
    perGpuGiB: perGpu,
    totalGiB: perGpu * gpus,
    headDim,
  };
  if (usesCompressedAttn(arch)) {
    const r = v4Reserved(arch, kvDtype, contextLength, tokens, sparseMla);
    result.compressed = { growGiB: r.grow / BYTES_PER_GIB, fixedGiB: r.fixed / BYTES_PER_GIB, inFlight: 2 * tokens, window: arch.compressedAttn!.window };
    if (arch.compressedAttn!.shared) result.compressed.shared = true;
  }
  return result;
}

/** What each GPU has left for the KV cache once its share of the weights and the
 *  overhead are in, in bytes (negative when they do not fit). */
function kvRoom(input: Omit<CalcInput, "concurrency" | "contextLength">, usableGiB: number): number {
  const gpus = Math.max(1, input.gpus ?? 1);
  const o = overheadPerGpu(input.arch, input.batch, gpus);
  return (usableGiB - o.totalGiB) * BYTES_PER_GIB - weightsOnGpu(input.arch, input.weightDtype, gpus, input.batch);
}

/**
 * Reverse calculation: given each GPU's usable memory (GiB) and everything except
 * concurrency, how many concurrent sequences fit?
 * Returns 0 if the model weights alone don't fit, and max_num_seqs for an encoder,
 * which keeps no cache to run out of.
 */
export function maxConcurrency(input: Omit<CalcInput, "concurrency">, usableGiB: number): number {
  const room = kvRoom(input, usableGiB);
  if (room <= 0) return 0;
  const batch = input.batch ?? SMALL_CARD_BATCH;
  const kvPerSeq = kvReservedPerSeq(input.arch, input.kvDtype, input.contextLength, batch.tokens, input.gpus ?? 1, batch.sparseMla);
  // Guard a degenerate arch (0 KV heads / 0 context) so we never divide by zero
  // and surface an "Infinity" in the UI.
  if (!(kvPerSeq > 0)) return input.arch.encoderOnly ? batch.seqs : 0;
  return Math.floor(room / kvPerSeq);
}

/**
 * Reverse calculation: max context length for a single sequence given each GPU's
 * usable memory.
 */
export function maxContextLength(input: Omit<CalcInput, "contextLength">, usableGiB: number): number {
  const { arch, kvDtype, concurrency } = input;
  if (!(concurrency > 0)) return 0;
  const perSeq = kvRoom(input, usableGiB) / concurrency;
  return contextWithin(arch, kvDtype, input.batch ?? SMALL_CARD_BATCH, perSeq, input.gpus ?? 1);
}

/** Why maxContextLength holds no context for the requests, null when it holds one:
 *  "weights" when the weights and the overhead leave no room for a cache; "requests"
 *  when the room holds fewer of them than asked even at the shortest context, with
 *  how many it holds there (`users`, 0 when not even one). What a request reserves
 *  does not fall to nothing with the context: a hybrid keeps its state blocks whatever
 *  the length, and Qwen3.8-27B's 7 blocks at one token are 0.34 GiB, so 128 requests
 *  did not fit on an H200 slice beside weights that fit, and the page had said the
 *  weights did not. */
export function contextShortfall(input: Omit<CalcInput, "contextLength">, usableGiB: number): { reason: "weights" | "requests"; users: number } | null {
  if (maxContextLength(input, usableGiB) > 0) return null;
  if (kvRoom(input, usableGiB) <= 0) return { reason: "weights", users: 0 };
  return { reason: "requests", users: maxConcurrency({ ...input, contextLength: 1 }, usableGiB) };
}

/** The longest context whose reservation on one GPU of a `tp`-wide group fits in
 *  `perSeq` bytes, up to the model's own. */
function contextWithin(arch: ModelArch, kvDtype: Dtype, batch: BatchShape, perSeq: number, tp = 1): number {
  const need = (ctx: number) => kvReservedPerSeq(arch, kvDtype, ctx, batch.tokens, tp, batch.sparseMla);
  if (perSeq <= 0 || (!(need(KV_RULES.block) > 0) && !arch.encoderOnly) || need(1) > perSeq) return 0;
  // The reservation grows with the context, in steps of a block; past the
  // sliding layers' bound only the full-attention layers keep growing, and a
  // model with none stops growing at all.
  const far = 2 ** 40;
  if (need(far) <= perSeq) return arch.maxContext ?? Number.MAX_SAFE_INTEGER;
  let lo = 1;
  let hi = 2;
  while (need(hi) <= perSeq) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (need(mid) <= perSeq) lo = mid;
    else hi = mid;
  }
  // Memory may hold more than the model reads: Qwen3-30B-A3B on one RTX PRO 6000
  // has room for 81k tokens a request at four requests, past its 40,960.
  return Math.min(lo, arch.maxContext ?? Infinity);
}

/** The fewest GPUs of `usableGiB` each that hold the deployment, counting the
 *  overhead on every one; by default only sizes vLLM can split the heads across
 *  (`validOnly` false counts memory alone). null when no size up to `limit` does. */
export function gpusNeeded(input: CalcInput, usableGiB: number, limit = 64, validOnly = true): number | null {
  const heads = input.arch.numAttentionHeads;
  const kv = input.arch.numKeyValueHeads || heads;
  for (let n = 1; n <= limit; n++) {
    if (validOnly && n > 1 && !tpValid(n, heads, kv)) continue;
    if (calculate({ ...input, gpus: n }).perGpuGiB <= usableGiB) return n;
  }
  return null;
}

/** Bytes of the weights in routed experts: what expert parallelism shards. Each
 *  token skips experts − k of them, so the total less the active parameters is
 *  (experts − k)/experts of all expert weights. 0 for a dense model. */
export function expertWeightBytes(arch: ModelArch, dtype: Dtype): number {
  const params = expertParams(arch);
  if (!params) return 0;
  // MXFP4 experts are the checkpoint's only 4-bit tensors, so by bytes they are a
  // smaller share than by count: 93% of gpt-oss-120b's, not 99%.
  if (arch.mxfp4 && dtype === "int4") return Math.min(weightsBytes(arch, dtype), (params * QUANT_BITS.int4!) / 8);
  // A quantized checkpoint keeps its embedding and output head in 16-bit, so the
  // experts get the quantized layers' bytes per parameter, not the average: for
  // Qwen3-30B-A3B at 4.5 bits the average left the shared layers a quarter of
  // what they read. A lookup table comes off at the rate perf.ts takes it off at:
  // DeepSeek-V4.1-Flash's are FP8 beside FP4 experts, and averaged in they put the
  // experts at 337 GiB where the files hold 269.
  const all = weightsBytes(arch, dtype);
  const loaded = arch.numParams - specOf(arch);
  const tables = QUANT_BITS[dtype] && arch.vocabSize && arch.hiddenSize ? arch.vocabSize * arch.hiddenSize * (arch.tieEmbeddings ? 1 : 2) : 0;
  const lookup = tables > 0 ? lookupOf(arch) : 0;
  const wide = 2 * tables + (lookup > 0 ? lookupBytes(arch, dtype) : 0);
  const perParam = tables > 0 && tables < loaded - params && wide < all ? (all - wide) / (loaded - tables - lookup) : all / loaded;
  return Math.min(all, params * perParam);
}

/** Parameters in the routed experts: what a token skips, scaled up by E/(E − k).
 *  The loaded weights hold no speculative layers; lookup tables are not experts and
 *  stay whole on every GPU. Counting both as unrouted experts put Qwen3.8-Flash-
 *  Next's expert share at 98% of its weights, where it is 68%. 0 for a dense model. */
function expertParams(arch: ModelArch): number {
  const e = arch.numExperts ?? 0;
  const k = arch.expertsPerToken ?? 0;
  if (e <= 1 || k <= 0 || k >= e || !arch.activeParams || !(arch.numParams > 0)) return 0;
  const loaded = arch.numParams - specOf(arch);
  const unrouted = loaded - lookupOf(arch) - arch.activeParams;
  const params = (unrouted * e) / (e - k);
  return params > 0 && params < loaded ? params : 0;
}

/** How much more room vLLM 0.36.0 gives MXFP4 routed experts on one GPU than their
 *  files take: its kernels want whole tiles of the hidden width and of each GPU's
 *  share of the expert width, and it pads both (fused_moe/oracle/mxfp4.py,
 *  mxfp4_round_up_hidden_size_and_intermediate_size). gpt-oss's 2880 is no multiple
 *  of 256, so Marlin (Turing to Ada, and GeForce and RTX PRO Blackwell) and
 *  FlashInfer's TRT-LLM kernel (B200, B300) hold its experts 9% larger at TP1; the
 *  Triton kernel on Hopper pads only the expert width, to 64. Under expert
 *  parallelism a GPU holds whole experts: `shards` is 1. 1 when nothing pads. */
export function mxfp4Pad(arch: ModelArch, kernel: BatchShape["mxfp4"], shards: number): number {
  if (!arch.mxfp4 || !kernel) return 1;
  const h = arch.hiddenSize;
  const i = Math.ceil((arch.moeIntermediateSize ?? arch.intermediateSize ?? 0) / Math.max(1, shards));
  if (!(h > 0) || !(i > 0)) return 1;
  // ROCm's 256 holds for gpt-oss, whose SwiGLU variant is neither SiLU nor SiTU.
  const [th, ti] = kernel === "triton" ? [1, 64] : kernel === "rocm" ? [256, 256] : [256, 128];
  const up = (x: number, t: number) => Math.ceil(x / t) * t;
  return (up(h, th) / h) * (up(i, ti) / i);
}

/** One GPU's weights as vLLM holds them, in bytes: its 1/`shards` share, with MXFP4
 *  experts padded to the card's kernel tile (mxfp4Pad). Only an MXFP4 checkpoint
 *  served as such (the 4-bit bucket) pads: sized at BF16 or FP8, gpt-oss-120b had
 *  come out 19 GiB larger on an A100. */
export function weightsOnGpu(arch: ModelArch, dtype: Dtype, shards: number, batch?: BatchShape): number {
  const n = Math.max(1, shards);
  const share = (weightsBytes(arch, dtype) - hostTableBytes(arch, dtype, batch)) / n;
  const pad = dtype === "int4" ? mxfp4Pad(arch, batch?.mxfp4, n) : 1;
  return pad === 1 ? share : share + (expertWeightBytes(arch, dtype) / n) * (pad - 1);
}

/** The speculative and lookup-table parameters, where they are a part of the total. */
function specOf(arch: ModelArch): number {
  return arch.specParams && arch.specParams < arch.numParams ? arch.specParams : 0;
}
function lookupOf(arch: ModelArch): number {
  return arch.lookupParams && arch.lookupParams < arch.numParams - specOf(arch) ? arch.lookupParams : 0;
}
/** The lookup tables' bytes within weightsBytes, at the rate it counts them. */
function lookupBytes(arch: ModelArch, dtype: Dtype): number {
  const bits = QUANT_BITS[dtype];
  return lookupOf(arch) * (bits ? bits / 8 : DTYPE_BYTES[dtype]);
}

/** Bytes of lookup tables vLLM keeps in the server's memory (moe.ts, lookupOnHost):
 *  every tensor-parallel rank pins its slice there, and replicas on one server share
 *  them (vllm/config/engram.py, dp_shared_memory). DeepSeek-V4.1-Flash's are 189 GiB
 *  of its 475. 0 on a machine whose GPU uses that same memory. */
export function hostTableBytes(arch: ModelArch, dtype: Dtype, batch?: BatchShape): number {
  return arch.lookupOnHost && !batch?.unified ? lookupBytes(arch, dtype) : 0;
}

/**
 * How a deployment spreads over GPUs: `dp` replicas, each `pp` pipeline stages of
 * `tp` tensor-parallel GPUs, every replica serving its share of the requests. A
 * stage holds its share of the layers, and with them of the weights and the cache.
 * With `ep` a MoE runs its attention data-parallel and spreads its routed experts
 * over the tp × dp GPUs of each stage (vLLM's --data-parallel-size with
 * --enable-expert-parallel, the layout DeepSeek's vLLM recipes use).
 */
export interface Layout {
  gpus: number;
  tp: number;
  pp: number;
  dp: number;
  ep: boolean;
  /** Requests each replica serves, and what the busiest GPU of the layout holds. */
  usersPerReplica: number;
  perGpuGiB: number;
}

type Shape = Pick<Layout, "tp" | "pp" | "dp" | "ep">;

/** Pipeline stages vLLM is asked for in practice; past these the stages idle more
 *  than they hold. */
const MAX_PP = 16;

/** Layer count per pipeline stage, matching vLLM's get_pp_indices
 *  (vllm/distributed/utils.py): evenly split, remainder distributed one each
 *  to the stages before the last, from the back. */
function stageCounts(layers: number, pp: number): number[] {
  const parts: number[] = Array(pp).fill(Math.floor(layers / pp));
  for (let i = 2; i < (layers % pp) + 2; i++) parts[pp - i]++;
  return parts;
}

/** The layer each of `pp` pipeline stages starts at, as vLLM splits the layers. */
function stageStarts(layers: number, pp: number): number[] {
  const parts = stageCounts(layers, pp);
  const starts = [0];
  for (const p of parts.slice(0, -1)) starts.push(starts[starts.length - 1] + p);
  return starts;
}

/** Whether vLLM runs the model on `pp` pipeline stages. DeepSeek V4.1 refuses a
 *  stage that starts between a compressed cache's source and a layer reading it
 *  ("PP splits inside a v4.1 kv-sharing group are not supported",
 *  vllm/models/deepseek_v41/attention.py): DeepSeek-V4.1-Flash runs on 2 stages,
 *  not on 4. */
export function ppAllowed(arch: ModelArch, pp: number): boolean {
  const c = arch.compressedAttn;
  if (pp <= 1 || !c?.shared) return true;
  return stageStarts(arch.numLayers, pp).every((s) => !!c.cuts?.includes(s));
}

/** Everything a layout's per-GPU sum reads that does not depend on the layout,
 *  worked out once: what one request's cache reserves, and the weights. */
function layoutBasis(input: Omit<CalcInput, "concurrency">) {
  const { arch, weightDtype, kvDtype, contextLength } = input;
  const batch = input.batch ?? SMALL_CARD_BATCH;
  const overhead = new Map<number, number>();
  const request = new Map<number, number>();
  const weights = weightsBytes(arch, weightDtype) - hostTableBytes(arch, weightDtype, batch);
  const expertBytes = expertWeightBytes(arch, weightDtype);
  // Single vocabulary table bytes (embed_tokens or lm_head): quantized checkpoints
  // keep both tables at 16-bit (2 B/param), matching weightsBytes / expertWeightBytes.
  const tableBytesPerParam = QUANT_BITS[weightDtype] ? 2 : DTYPE_BYTES[weightDtype];
  const rawTable = arch.vocabSize && arch.hiddenSize ? arch.vocabSize * arch.hiddenSize * tableBytesPerParam : 0;
  const rawTables = rawTable * (arch.tieEmbeddings ? 1 : 2);
  const tableBytes = rawTables > 0 && rawTables < weights - expertBytes ? rawTable : 0;
  const allTablesBytes = tableBytes ? rawTables : 0;
  return {
    arch,
    batch,
    layers: Math.max(1, arch.numLayers),
    experts: arch.numExperts ?? 0,
    weights,
    expertBytes,
    tableBytes,
    allTablesBytes,
    /** Only MXFP4 weights served as such pad to the kernel's tile (weightsOnGpu). */
    padsMxfp4: weightDtype === "int4",
    /** What one request's cache reserves on a GPU of a tensor-parallel group, cached. */
    perRequest(tp: number): number {
      if (!request.has(tp)) request.set(tp, kvReservedPerSeq(arch, kvDtype, contextLength, batch.tokens, tp, batch.sparseMla));
      return request.get(tp)!;
    },
    /** Overhead per GPU at a tensor-parallel size (overhead.ts), cached. */
    overhead(tp: number): number {
      if (!overhead.has(tp)) overhead.set(tp, overheadPerGpu(arch, batch, tp).totalGiB);
      return overhead.get(tp)!;
    },
  };
}
type Basis = ReturnType<typeof layoutBasis>;

/** The busiest pipeline stage's share of the layers: vLLM spreads the remainder
 *  of an uneven split over the stages before the last (get_pp_indices). */
function stageShare(b: Basis, pp: number): number {
  return Math.ceil(b.layers / pp) / b.layers;
}

/** What a layout's busiest GPU holds besides the cache, in GiB: its share of the
 *  weights, the overhead, and buffers to exchange tokens when no tensor-parallel
 *  group already keeps them. Expert parallelism gives the first GPUs one expert
 *  more when the experts do not split evenly (vLLM's determine_expert_map). Under
 *  pipeline parallelism (pp > 1), embed_tokens sits on stage 0 and lm_head on the
 *  last stage (each sharded across tp via VocabParallelEmbedding / ParallelLMHead)
 *  rather than split uniformly across middle stages. */
function layoutFixedGiB(b: Basis, l: Shape): number {
  const experts = l.ep ? b.expertBytes : 0;
  const expertShare = l.ep ? Math.ceil(b.experts / (l.tp * l.dp)) / b.experts : 1 / l.tp;
  // MXFP4 experts padded to the card's kernel tile: whole experts under EP, else each GPU's slice of them.
  const pad = b.padsMxfp4 ? (mxfp4Pad(b.arch, b.batch.mxfp4, l.ep ? 1 : l.tp) - 1) * b.expertBytes * (l.ep ? expertShare : 1 / l.tp) : 0;
  let weights: number;
  if (l.pp > 1 && b.tableBytes > 0) {
    const layerPerGpu = (b.weights - experts - b.allTablesBytes) / l.tp + experts * expertShare + pad;
    const edgeTable = b.tableBytes / l.tp;
    const parts = stageCounts(b.layers, l.pp);
    let maxStage = 0;
    for (let s = 0; s < l.pp; s++) {
      const w = (parts[s] / b.layers) * layerPerGpu + (s === 0 || s === l.pp - 1 ? edgeTable : 0);
      if (w > maxStage) maxStage = w;
    }
    weights = maxStage;
  } else {
    const stage = stageShare(b, l.pp);
    weights = ((b.weights - experts) / l.tp + experts * expertShare + pad) * stage;
  }
  const comm = l.tp === 1 && (l.ep || l.pp > 1) ? COMM_GIB : 0;
  return weights / BYTES_PER_GIB + b.overhead(l.tp) + comm;
}

/** One request's cache on a GPU of the layout, in GiB: its stage's layers, split
 *  across the tensor-parallel group as far as the KV heads go. */
function layoutRequestGiB(b: Basis, l: Shape): number {
  return (b.perRequest(l.tp) * stageShare(b, l.pp)) / BYTES_PER_GIB;
}

function layoutPerGpu(b: Basis, l: Shape, users: number): number {
  return layoutFixedGiB(b, l) + Math.ceil(Math.max(1, users) / l.dp) * layoutRequestGiB(b, l);
}

/**
 * The fewest GPUs of `usableGiB` each that serve the deployment, and how: replicas
 * of tensor-parallel groups vLLM accepts, split into pipeline stages when that
 * helps, and for a MoE data-parallel attention with its experts spread over the
 * GPUs. Tensor parallelism alone cannot hold more requests than one card's cache
 * once the KV heads run out (one MLA latent or one KV head is held whole on every
 * GPU); pipeline stages and replicas can. It searches what layoutsOn sizes: up to
 * MAX_PP stages, experts split evenly or not. Adding requests or context never
 * lowers the count. Of the layouts on that many GPUs it returns the one layoutsOn
 * puts first with the same `speed`. null when none up to `limit` GPUs does.
 */
export function layoutFor(input: CalcInput, usableGiB: number, limit = 1024, speed?: LayoutSpeed): Layout | null {
  const b = layoutBasis(input);
  const { arch } = input;
  const heads = arch.numAttentionHeads;
  const kv = arch.numKeyValueHeads || heads;
  const users = Math.max(1, input.concurrency);
  const moe = b.expertBytes > 0;
  let best: Layout | null = null;
  const better = (l: Layout) =>
    !best || l.gpus < best.gpus || (l.gpus === best.gpus && (l.pp < best.pp || (l.pp === best.pp && l.dp < best.dp)));
  for (let tp = 1; tp <= Math.min(heads, limit); tp++) {
    if (!tpValid(tp, heads, kv)) continue;
    for (let pp = 1; pp <= Math.min(MAX_PP, b.layers, Math.floor(limit / tp)); pp++) {
      if (!ppAllowed(arch, pp)) continue;
      for (const ep of moe && b.experts >= 2 * tp ? [false, true] : [false]) {
        // Without expert parallelism, replicas past one per request add nothing;
        // with it, expert-parallel size (tp × dp) cannot exceed the expert count.
        const epCap = Math.floor(b.experts / tp);
        const top = ep ? Math.min(Math.floor(limit / (tp * pp)), epCap) : Math.min(Math.floor(limit / (tp * pp)), users);
        // Replica counts to try, ascending; expert parallelism needs two or more.
        const first = ep ? 2 : 1;
        const count = (i: number) => first + i;
        const n = top - first + 1;
        const fits = (dp: number) => layoutPerGpu(b, { tp, pp, dp, ep }, users) <= usableGiB;
        if (n < 1 || !fits(count(n - 1))) continue;
        // What a GPU holds only falls as replicas are added: halve towards the fewest.
        let lo = -1;
        let hi = n - 1;
        while (hi - lo > 1) {
          const mid = Math.floor((lo + hi) / 2);
          if (fits(count(mid))) hi = mid;
          else lo = mid;
        }
        const dp = count(hi);
        const l: Layout = { gpus: tp * pp * dp, tp, pp, dp, ep, usersPerReplica: Math.ceil(users / dp), perGpuGiB: layoutPerGpu(b, { tp, pp, dp, ep }, users) };
        if (better(l)) best = l;
      }
    }
  }
  // Of the layouts on that many GPUs, the one the count's own sizing puts first,
  // so the fewest GPUs and those GPUs given as the count agree on how to run it.
  if (!best) return null;
  return layoutsOn(input, usableGiB, best.gpus, speed).find((f) => f.fits)?.layout ?? best;
}

/**
 * typicalConcurrency on one replica of a layout (layoutsOn): the requests each
 * data-parallel rank of it — the whole replica, without expert parallelism —
 * serves at once under a typical load, at most max_num_seqs, which vLLM counts per
 * rank. A stage's GPUs hold their layers' share of each request, a shared prefix
 * once. On one tensor-parallel group it is typicalConcurrency's figure.
 */
export function typicalOnLayout(
  input: Omit<CalcInput, "concurrency" | "gpus">,
  usableGiB: number,
  load: TypicalLoad,
  l: Pick<Layout, "tp" | "pp" | "dp" | "ep">,
): number {
  const inUse = tokensInUse(load, input.contextLength);
  const b = layoutBasis({ ...input, contextLength: inUse });
  const room = usableGiB - layoutFixedGiB(b, l);
  const per = layoutRequestGiB(b, l);
  if (room > 0 && input.arch.encoderOnly) return b.batch.seqs;
  if (room <= 0 || !(per > 0)) return 0;
  const prefix = kvSharedPrefix(input.arch, input.kvDtype, Math.min(load.sharedPrefix, inUse), l.tp, b.batch.sparseMla);
  const shared = Math.min((prefix * stageShare(b, l.pp)) / BYTES_PER_GIB, per);
  if (room < shared) return 0;
  const unique = per - shared;
  const fit = unique > 0 ? Math.floor((room - shared) / unique) : b.batch.seqs;
  return Math.max(0, Math.min(fit, b.batch.seqs));
}

/** One layout of a given number of GPUs, sized for a load. */
export interface LayoutFit {
  layout: Layout;
  /** Whether the requests at the context fit, and the most of each it holds:
   *  requests at this context, and context for this many requests. */
  fits: boolean;
  maxUsers: number;
  maxContext: number;
  /** Whether the weights and the overhead leave a GPU of it room for any cache, and
   *  the most requests it holds at the shortest context: why maxContext is 0 when it
   *  is (contextShortfall). */
  room: boolean;
  shortUsers: number;
  /** Milliseconds per output token each request sees (LayoutSpeed), when ranked by speed. */
  stepMs?: number;
}

/** Milliseconds per output token on a layout at its share of the requests
 *  (perf.ts, layoutSpeed): what layoutsOn ranks the layouts that hold a load by. */
export type LayoutSpeed = (l: Layout) => number;

/** Layouts within this share of the fastest count as equally fast. The multi-GPU
 *  costs behind the figure — a pipeline handover, an expert dispatch — are
 *  estimates (perf.ts, ALLREDUCE_MS), while what a GPU holds is counted, so a few
 *  per cent of speed is not worth giving up requests for. */
const SPEED_BAND = 0.1;

/**
 * Every way vLLM can run the deployment on exactly `gpus` GPUs of `usableGiB`
 * each — tensor parallel where the heads allow, up to MAX_PP pipeline stages,
 * replicas, and for a MoE expert parallelism, the experts split evenly or not —
 * the best first:
 *   1. those that hold the requests at this context;
 *   2. of those, the ones without pipeline stages, when any holds them: vLLM's
 *      recipes run one node with tensor, data and expert parallelism and keep
 *      pipeline stages for several nodes (DeepSeek-V3, DeepSeek-V4-Flash,
 *      gpt-oss-120b, Llama 3.3 70B);
 *   3. of those, the ones within SPEED_BAND of the fastest (`speed`);
 *   4. then the most requests, the faster, fewer pipeline stages, fewer replicas.
 * When none holds the requests, the most requests first. Ranked by memory alone
 * the first held the most requests, which put one request of DeepSeek-V4-Flash
 * on 4× H200 at 256k on four pipeline stages (57 requests, 6.5 ms a token) where
 * its recipe runs tensor parallel (TP 4: 15 requests, 4.9 ms). Without `speed`
 * (a device with no published bandwidth) every layout counts as equally fast.
 * The same rules layoutFor searches.
 */
export function layoutsOn(input: CalcInput, usableGiB: number, gpus: number, speed?: LayoutSpeed): LayoutFit[] {
  const b = layoutBasis(input);
  const { arch, kvDtype } = input;
  const heads = arch.numAttentionHeads;
  const kv = arch.numKeyValueHeads || heads;
  const users = Math.max(1, input.concurrency);
  const moe = b.expertBytes > 0;
  const out: LayoutFit[] = [];
  for (let tp = 1; tp <= gpus; tp++) {
    if (gpus % tp || !tpValid(tp, heads, kv)) continue;
    for (let pp = 1; pp <= Math.min(gpus / tp, MAX_PP); pp++) {
      if ((gpus / tp) % pp || pp > b.layers || !ppAllowed(arch, pp)) continue;
      const dp = gpus / (tp * pp);
      for (const ep of moe && dp > 1 && tp * dp <= b.experts ? [false, true] : [false]) {
        const shape = { tp, pp, dp, ep };
        const room = usableGiB - layoutFixedGiB(b, shape);
        const per = layoutRequestGiB(b, shape);
        // Requests a replica holds at `each` GiB of cache; an encoder's take none, up to max_num_seqs.
        const held = (each: number) => (room <= 0 ? 0 : arch.encoderOnly ? b.batch.seqs : each > 0 ? Math.floor(room / each) : 0) * dp;
        // The longest context each replica's share of the requests fits in.
        const perSeq = room > 0 ? (room * BYTES_PER_GIB) / stageShare(b, pp) / Math.ceil(users / dp) : 0;
        // What one request reserves at a single token, on a GPU of the layout.
        const least = (kvReservedPerSeq(arch, kvDtype, 1, b.batch.tokens, tp, b.batch.sparseMla) * stageShare(b, pp)) / BYTES_PER_GIB;
        const layout: Layout = { gpus, ...shape, usersPerReplica: Math.ceil(users / dp), perGpuGiB: layoutPerGpu(b, shape, users) };
        out.push({
          layout,
          fits: layout.perGpuGiB <= usableGiB,
          maxUsers: held(per),
          maxContext: contextWithin(arch, kvDtype, b.batch, perSeq, tp),
          room: room > 0,
          shortUsers: held(least),
          ...(speed ? { stepMs: speed(layout) } : {}),
        });
      }
    }
  }
  // 0: holds the requests without pipeline stages, 1: with them, 2: does not hold them.
  const tier = (f: LayoutFit) => (!f.fits ? 2 : f.layout.pp > 1 ? 1 : 0);
  const ms = (f: LayoutFit) => f.stepMs ?? 0;
  const fastest = [0, 1].map((t) => Math.min(...out.filter((f) => tier(f) === t).map(ms)));
  const slow = (f: LayoutFit) => (tier(f) < 2 && ms(f) > fastest[tier(f)] * (1 + SPEED_BAND) ? 1 : 0);
  return out.sort(
    (x, y) =>
      tier(x) - tier(y) ||
      slow(x) - slow(y) ||
      y.maxUsers - x.maxUsers ||
      ms(x) - ms(y) ||
      x.layout.pp - y.layout.pp ||
      x.layout.dp - y.layout.dp,
  );
}
