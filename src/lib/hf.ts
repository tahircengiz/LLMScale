// Hugging Face Hub integration — runs entirely client-side.
// CORS is fully supported by HF (the API reflects the Origin header), so no
// proxy is needed. Gated models (Llama, Gemma, some Mistral) return 401 on
// config.json from the browser; for those we fall back to the bundled arch DB.

import type { Dtype, ModelArch } from "./calc";
import { findKnownByHfId } from "./models.ts";
import { activeParamsOf, denseParamsOf, expertCount, expertsPerToken, expertWidth, lookupOnHost, lookupParams, specParamsOf, withoutSpecLayers } from "./moe.ts";
import { encoderOnly, transformersBackend, vllmRefuses } from "./vllmSupport.ts";
import { compressedLayers, crossAttention, layerPlan, mimoAttention, nasAttention, sparseIndexer, textConfig, unmodelledCacheKeys } from "./layers.ts";
import { digestTensors, specTensors } from "./tensors.ts";
import {
  buildSecuritySummary,
  parseSecurityRepoStatus,
  type HfSecurityRepoStatus,
  type HfSecuritySummary,
} from "./hfSecurity.ts";
export type { HfSecurityRepoStatus, HfSecuritySummary } from "./hfSecurity.ts";

const HF = "https://huggingface.co";

/** fetch with an abort timeout so a blocked / black-holed network (e.g. a proxy
 * that never responds) fails fast instead of hanging the search box or the
 * model resolver forever. Aborted requests reject → callers fall back. */
async function fetchWithTimeout(url: string, ms = 8000, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface HfSearchResult {
  id: string;
  downloads?: number;
  likes?: number;
  gated?: boolean | string;
  pipeline_tag?: string;
}

export interface HfModelInfo {
  id: string;
  gated: boolean;
  numParams: number | null;
  modelType?: string;
  /** dtype of the largest safetensors shard, e.g. "BF16". */
  paramDtype?: string;
  /** Full safetensors dtype→element-count map (for the precision-mix chart). */
  dtypeParams?: Record<string, number>;
  /** Hub tags (e.g. "conversational", "code", "multimodal", language codes). */
  tags: string[];
  /** Primary pipeline tag, e.g. "text-generation", "feature-extraction". */
  pipelineTag?: string;
  /** Base model this repo was quantized/fine-tuned from (for GGUF/AWQ/FP8 repos). */
  baseModel?: string;
  // Hub metadata (surfaced for the Model Anatomy tab).
  downloads?: number;
  likes?: number;
  license?: string;
  createdAt?: string;
  lastModified?: string;
  /** Total on-disk repo size in bytes. */
  usedStorage?: number;
  /** Bytes in the repository's top-level safetensors weight files. */
  weightFileBytes?: number;
  /** Bytes in its top-level PyTorch weights (pytorch_model.bin, or its shards). */
  binFileBytes?: number;
  /** The repository's file names. */
  files?: string[];
  /** Bytes in its model.safetensors.index.json, when it has one. */
  indexBytes?: number;
  /** Bytes in the top-level weight files that hold only speculative-decoding layers
   *  (an mtp.safetensors), counted in weightFileBytes too. */
  specFileBytes?: number;
  /** Repository-level HF Hub security scan status (`?securityStatus=true`). */
  securityRepoStatus?: HfSecurityRepoStatus;
}

/** Bytes in a repository's weight files: its top-level .safetensors, without an
 *  adapter's and, when the Hugging Face layout is there too, without Mistral's
 *  consolidated copy (subfolders such as gpt-oss's original/ hold other copies). */
export function weightFileBytes(files: { name: string; size?: number }[]): number | undefined {
  const st = files.filter((f) => !f.name.includes("/") && f.name.endsWith(".safetensors") && !f.name.startsWith("adapter_model"));
  const hf = st.filter((f) => !f.name.startsWith("consolidated"));
  const use = hf.length ? hf : st;
  if (!use.length || use.some((f) => typeof f.size !== "number")) return undefined;
  return use.reduce((a, f) => a + (f.size as number), 0);
}

/** Extract the base model id from cardData.base_model or a base_model:* tag. */
function baseModelOf(d: any): string | undefined {
  const cd = d?.cardData?.base_model;
  if (typeof cd === "string" && cd.includes("/")) return cd;
  if (Array.isArray(cd) && typeof cd[0] === "string" && cd[0].includes("/")) return cd[0];
  const tag = (d?.tags ?? []).find((t: unknown) => typeof t === "string" && t.startsWith("base_model:"));
  if (typeof tag === "string") {
    const id = tag.slice("base_model:".length).replace(/^(quantized|finetune|merge|adapter|lora):/, "");
    if (id.includes("/")) return id;
  }
  return undefined;
}

export type ArchSource = "config" | "base" | "bundled" | "partial";

export type WarningKey = "gatedBundled" | "gatedUnknown" | "configFailed" | "archFromBase" | "archFromMirror";

export interface ResolvedModel {
  hfId: string;
  arch: ModelArch | null;
  /** Best-known total parameter count, even when full arch is unavailable. */
  numParams: number;
  gated: boolean;
  source: ArchSource;
  modelType?: string;
  isMoE?: boolean;
  /** Hub tags + pipeline tag — capability signals for the task-fit checker. */
  tags: string[];
  pipelineTag?: string;
  /** Effective weight precision detected from quant config / name / torch_dtype. */
  weightDtype?: Dtype;
  /** FP8 KV-cache precision, only when the model ships a kv_cache_scheme. */
  kvDtype?: Dtype;
  warningKey?: WarningKey;
  /** Raw hub metadata already fetched here — reused by the Anatomy tab to avoid
   * a second round-trip. */
  info?: HfModelInfo | null;
  /** The config.json this resolution used (the base model's for source "base"),
   * so callers can read extra fields (intermediate_size, experts, rope…). */
  cfg?: any;
  /** The public copy the config came from, for a gated model (warning "archFromMirror"). */
  mirror?: string;
  /** Live HF Hub security scan & serialization telemetry (present when Hub metadata loaded). */
  security?: HfSecuritySummary;
}

/** Public copies of a gated repo's config: Unsloth republishes most gated Llama
 *  and Gemma repos ungated, under the same name or, for Llama 3.1, "Meta-" before it. */
export function mirrorIds(hfId: string): string[] {
  const [org, name] = hfId.split("/");
  if (!org || !name || org.toLowerCase() === "unsloth") return [];
  const out = [`unsloth/${name}`];
  if (/^Llama-3\.1-/i.test(name)) out.push(`unsloth/Meta-${name}`);
  return out;
}

/** The stand-in the pages size a model on when nothing about it could be read: a
 *  32-layer, 4,096-wide decoder of its parameter count. Marked, so its figures are
 *  never shown as the model's own. */
export function placeholderArch(numParams: number): ModelArch {
  return { numParams: numParams || 7e9, numLayers: 32, hiddenSize: 4096, numAttentionHeads: 32, numKeyValueHeads: 8, placeholder: true };
}

/** Rough parameter count parsed from a repo id, e.g. "...-35B-A3B" → 35e9.
 * Used only as a fallback when the API has no safetensors size (e.g. GGUF repos).
 * Takes the largest "<n>B" token so "8x7B" / "30B-A3B" lean toward total size. */
export function paramsFromName(id: string): number {
  let max = 0;
  for (const m of id.matchAll(/(\d+(?:\.\d+)?)\s*b\b/gi)) {
    max = Math.max(max, parseFloat(m[1]));
  }
  if (max > 0) return max * 1e9;
  // Smaller models say millions: facebook/opt-125m read as no size at all, and
  // with no safetensors count to fall back on its config was never used.
  for (const m of id.matchAll(/(\d+(?:\.\d+)?)\s*m\b/gi)) {
    max = Math.max(max, parseFloat(m[1]));
  }
  return max > 0 ? max * 1e6 : 0;
}

/** Autocomplete search ranked by downloads.
 * Note: we deliberately do NOT filter by `text-generation` — many popular
 * quantized/derivative repos (e.g. RedHatAI FP8/NVFP4) omit that pipeline tag,
 * and filtering would hide them. Non-LLM hits still resolve gracefully. */
export async function searchModels(query: string, limit = 15): Promise<HfSearchResult[]> {
  if (!query.trim()) return [];
  const url = `${HF}/api/models?search=${encodeURIComponent(query)}&sort=downloads&direction=-1&limit=${limit}`;
  const res = await fetchWithTimeout(url, 5000);
  if (!res.ok) throw new Error(`HF search failed: ${res.status}`);
  return (await res.json()) as HfSearchResult[];
}

/** Fetch model metadata (param count + gated flag) — works even for gated models. */
export async function fetchModelInfo(hfId: string): Promise<HfModelInfo> {
  // blobs=true adds each file's size (sizes quantized checkpoints exactly);
  // securityStatus=true includes HF's securityRepoStatus in the same round-trip.
  const res = await fetchWithTimeout(`${HF}/api/models/${hfId}?blobs=true&securityStatus=true`, 8000);
  if (!res.ok) throw new Error(`Model not found: ${res.status}`);
  const d = await res.json();
  // GGUF repos expose params under `gguf.total` instead of `safetensors.total`.
  const params = d?.safetensors?.total ?? d?.gguf?.total ?? null;
  const dtypeParams: Record<string, number> | undefined = d?.safetensors?.parameters;
  let paramDtype: string | undefined;
  if (dtypeParams) {
    paramDtype = Object.entries(dtypeParams).sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  return {
    id: d?.id ?? hfId,
    gated: Boolean(d?.gated) && d?.gated !== false,
    numParams: typeof params === "number" ? params : null,
    modelType: d?.config?.model_type,
    paramDtype,
    dtypeParams,
    tags: Array.isArray(d?.tags) ? d.tags : [],
    pipelineTag: d?.pipeline_tag,
    baseModel: baseModelOf(d),
    downloads: typeof d?.downloads === "number" ? d.downloads : undefined,
    likes: typeof d?.likes === "number" ? d.likes : undefined,
    license: d?.cardData?.license,
    createdAt: d?.createdAt,
    lastModified: d?.lastModified,
    usedStorage: typeof d?.usedStorage === "number" ? d.usedStorage : undefined,
    files: Array.isArray(d?.siblings) ? d.siblings.map((x: any) => String(x.rfilename)) : undefined,
    weightFileBytes: Array.isArray(d?.siblings)
      ? weightFileBytes(d.siblings.map((x: any) => ({ name: String(x.rfilename), size: x.size })))
      : undefined,
    binFileBytes: Array.isArray(d?.siblings)
      ? d.siblings.reduce((a: number, x: any) => a + (/^pytorch_model(-\d+-of-\d+)?\.bin$/.test(x?.rfilename) && typeof x.size === "number" ? x.size : 0), 0)
      : undefined,
    indexBytes: Array.isArray(d?.siblings)
      ? d.siblings.find((x: any) => x?.rfilename === "model.safetensors.index.json" && typeof x.size === "number")?.size
      : undefined,
    specFileBytes: Array.isArray(d?.siblings)
      ? specFileBytes(d.siblings.map((x: any) => ({ name: String(x.rfilename), size: x.size })))
      : undefined,
    securityRepoStatus: parseSecurityRepoStatus(d?.securityRepoStatus),
  };
}

/** Bytes in a repository's top-level weight files that hold the multi-token-prediction
 *  layers alone, by their name (mtp.safetensors, as RedHatAI ships Qwen3.5 and Qwen3.8):
 *  vLLM does not load them without a speculative config. undefined when there is none. */
export function specFileBytes(files: { name: string; size?: number }[]): number | undefined {
  const mtp = files.filter((f) => /^mtp(?:[-_.]\w+)*\.safetensors$/i.test(f.name) && typeof f.size === "number");
  return mtp.length ? mtp.reduce((a, f) => a + (f.size as number), 0) : undefined;
}

/** Model types whose Transformers config ties the embedding and the output head
 *  when the config does not say. */
const TIED_BY_DEFAULT = new Set(["gemma", "gemma2", "gemma3", "gemma3_text", "gpt2", "falcon"]);

/** The feed-forward width. Gemma 3n lists one per layer, which made the overhead
 *  NaN; the widest sets the activation peak (overhead.ts). */
function ffnWidth(c: any): number | undefined {
  const w = c.intermediate_size ?? c.ffn_dim ?? c.n_inner;
  if (typeof w === "number" && w > 0) return w;
  if (Array.isArray(w)) {
    const max = Math.max(...w.filter((x: unknown): x is number => typeof x === "number"));
    return max > 0 ? max : undefined;
  }
  return undefined;
}

/** Pull various config key spellings into our normalized arch shape. Exported for
 *  scripts/test-moe.ts. */
export function archFromConfig(cfg: any, numParams: number): ModelArch | null {
  // Multimodal models nest the LLM dims (text_config, llm_config, Qwen-Omni's
  // thinker_config, DeepSeek-VL2's language_config), some leaving their defaults out.
  const c = textConfig(cfg);
  // Bloom spells the width n_embed, MPT the depth n_layers and the heads n_heads.
  const numLayers = c.num_hidden_layers ?? c.n_layer ?? c.num_layers ?? c.n_layers;
  const hiddenSize = c.hidden_size ?? c.n_embd ?? c.n_embed ?? c.d_model;
  const numAttentionHeads = c.num_attention_heads ?? c.n_head ?? c.num_heads ?? c.n_heads;
  if (!numLayers || !hiddenSize || !numAttentionHeads) return null;
  // Every spelling vLLM reads (model_arch_config_convertor.py): Falcon's n_head_kv
  // and multi_query, ChatGLM's multi_query_group_num, Step's num_attention_groups.
  // Falling back to every head made Falcon-7B's cache 71x and GLM-4-9B's 16x too large.
  const nas = nasAttention(c, numLayers);
  // MiMo-V2's sliding layers hold most of its cache, so their shape stands for all (layers.ts).
  const mimo = mimoAttention(c, numLayers);
  const numKeyValueHeads = mimo?.kvHeads ??
    c.num_key_value_heads ?? c.num_kv_heads ?? c.n_head_kv ??
    (c.multi_query_attention !== false ? c.multi_query_group_num : undefined) ??
    c.num_attention_groups ?? (c.multi_query === true ? 1 : undefined) ?? nas?.kvHeads ?? numAttentionHeads;
  // MLA configs declare qk_nope_head_dim + qk_rope_head_dim as the real Q/K head
  // width (e.g. DeepSeek-V3: 128 + 64 = 192; GLM-5: 192 + 64 = 256 even though
  // Transformers writes head_dim: 64 for the RoPE slice; GLM-5.3-Flash: 256 + 0 = 256
  // with head_dim: 0; Kimi-Linear: 128 + 64 = 192 with default head_dim: 72).
  const mlaHeadDim =
    c.kv_lora_rank &&
    typeof c.qk_nope_head_dim === "number" &&
    typeof c.qk_rope_head_dim === "number" &&
    c.qk_nope_head_dim > 0 &&
    c.qk_rope_head_dim >= 0
      ? c.qk_nope_head_dim + c.qk_rope_head_dim
      : undefined;
  const arch: ModelArch = {
    numParams,
    numLayers,
    hiddenSize,
    intermediateSize: ffnWidth(c) ?? nas?.ffn,
    numAttentionHeads,
    numKeyValueHeads,
    headDim: mimo?.headDim ?? mlaHeadDim ?? c.head_dim,
    // Multi-head latent attention. Both are needed before the KV formula
    // switches, so a config carrying only one is left on the ordinary path.
    kvLoraRank: c.kv_lora_rank,
    qkRopeHeadDim: c.qk_rope_head_dim,
    vocabSize: c.vocab_size,
    // The keys vLLM's _get_and_verify_max_len reads, in its order (Kimi-Linear has
    // only model_max_length).
    maxContext: c.max_position_embeddings ?? c.n_positions ?? c.max_seq_len ?? c.seq_length ?? c.model_max_length ??
      c.max_sequence_length ?? c.max_seq_length ?? c.seq_len,
  };
  // Values narrower than keys (MiMo-V2, and MLA such as DeepSeek-V3: 192 and 128).
  // Under MLA kvBytesPerLayerToken uses kvLoraRank + qkRopeHeadDim, so vHeadDim
  // informs attention FLOPs (perf.ts attnWidth) and LoRA v/o shapes (train.ts).
  const vHeadDim = mimo ? mimo.vHeadDim : c.kv_lora_rank && typeof c.qk_rope_head_dim !== "number" ? undefined : c.v_head_dim;
  if (typeof vHeadDim === "number" && vHeadDim > 0 && vHeadDim !== (arch.headDim ?? Math.floor(hiddenSize / numAttentionHeads))) arch.vHeadDim = vHeadDim;
  // mllama's cross-attention layers keep one image's keys and values.
  const cross = crossAttention(cfg, numLayers);
  if (cross) arch.crossAttn = cross;
  const experts = expertCount(c);
  const perTok = expertsPerToken(c);
  if (experts && experts > 1 && perTok) [arch.numExperts, arch.expertsPerToken] = [experts, perTok];
  const moeWidth = expertWidth(c);
  if (arch.numExperts && typeof moeWidth === "number") arch.moeIntermediateSize = moeWidth;
  // An absent flag takes the family's default in Transformers: tied for Gemma, GPT-2
  // and Falcon, untied for the rest (Llama, Qwen, Mistral…). Reading every absent
  // flag as untied put Gemma 2 9B's INT4 estimate 21% high.
  arch.tieEmbeddings = (c.tie_word_embeddings ?? cfg?.tie_word_embeddings ?? TIED_BY_DEFAULT.has(String(c.model_type ?? cfg?.model_type ?? ""))) === true;
  // DeepSeek V4 keeps most of its context compressed 4x or 128x (calc.ts).
  const compressed = compressedLayers(c);
  if (compressed) arch.compressedAttn = compressed;
  // DeepSeek Sparse Attention keeps an indexer key per token beside MLA's latent (calc.ts).
  const sparse = sparseIndexer(c);
  if (sparse) arch.sparseAttn = sparse;
  // Decode speed reads the ACTIVE parameters (perf.ts), and the weights leave the
  // speculative-decoding layers out (calc.ts).
  countParams(arch, c);
  // What the sizing does not follow yet, said beside the figures.
  const unmodelled = unmodelledCacheKeys(c);
  if (unmodelled.length) arch.unmodelled = unmodelled;
  const refused = vllmRefuses(cfg);
  if (refused) arch.notInVllm = refused;
  // An encoder has no output head. Read as an untied one, bge-m3's INT4 weights came
  // out 0.98 GiB with its 250k-word table counted twice, where they are 0.63.
  if (encoderOnly(cfg)) arch.encoderOnly = arch.tieEmbeddings = true;
  if (transformersBackend(cfg)) arch.transformersBackend = true;
  // The vision encoder vLLM profiles before the language model (overhead.ts).
  const vision = visionEncoder(cfg);
  if (vision) arch.vision = vision;
  // MXFP4 (gpt-oss) quantizes the routed experts only; vLLM pads them to its kernel's tile (calc.ts, mxfp4Pad).
  const q = cfg?.quantization_config ?? c.quantization_config;
  if (arch.numExperts && String(q?.quant_method ?? "").toLowerCase() === "mxfp4") arch.mxfp4 = true;
  // Sliding windows and hybrid layers cache less than every layer at full context.
  const plan = compressed ? undefined : layerPlan(c);
  if (plan) {
    if (plan.attention !== numLayers) arch.attnLayers = plan.attention;
    if (plan.sliding && plan.window) [arch.slidingLayers, arch.slidingWindow] = [plan.sliding, plan.window];
    if (plan.stateBytesPerSeq) [arch.stateBytesPerSeq, arch.stateLayers] = [plan.stateBytesPerSeq, plan.stateLayers];
    if (plan.globalAttn) arch.globalAttn = plan.globalAttn;
  }
  // A tied head the checkpoint stores anyway: the Hub counts it, vLLM never loads it.
  const stored = storedTiedHead(arch, c, numParams);
  if (stored) {
    arch.numParams = numParams - stored;
    countParams(arch, c);
  }
  return arch;
}

/** Parameters of an output head a checkpoint stores although its config ties the
 *  head to the embedding. Qwen3-0.6B and 1.7B ship lm_head.weight beside
 *  model.embed_tokens.weight; the Hub counts both (751.6M and 2.03B) and vLLM skips
 *  the copy (qwen3.py loads with skip_prefixes ["lm_head."] when tied): 1.12 and
 *  3.22 GiB loaded, where the Hub's count made them 26% and 18% heavier. The Hub's
 *  API names no tensors, so the copy is read from the counts: the Hub's total is
 *  the config's (denseParamsOf) plus one vocabulary × hidden table, to within 1% of
 *  that table. 0 for an untied head, a config denseParamsOf does not count, or
 *  totals that do not differ by the table (Qwen3-4B, Llama 3.2 and Gemma store
 *  the embedding once). */
export function storedTiedHead(arch: ModelArch, cfg: any, hubParams: number): number {
  if (!arch.tieEmbeddings || !arch.vocabSize || !(hubParams > 0)) return 0;
  const counted = denseParamsOf(arch, cfg);
  if (!counted) return 0;
  const head = arch.vocabSize * arch.hiddenSize;
  return Math.abs(hubParams - head - counted) <= 0.01 * head ? head : 0;
}

/** A multimodal model's vision encoder as vLLM profiles it: the patches of the
 *  largest image it takes, the tokens they become, and its width. Qwen-VL reads any
 *  resolution; vLLM's default ceiling is 16,384 tokens of 2×2-merged patches
 *  (max_pixels 12,845,056 at patch 14, 16,777,216 at 16). Gemma 4 pools 3×3 patches
 *  into each of its soft tokens; SigLIP, CLIP and Pixtral towers see a fixed size. */
export function visionEncoder(cfg: any): ModelArch["vision"] | undefined {
  const vc = cfg?.vision_config;
  if (!vc || typeof vc !== "object") return undefined;
  const hidden = vc.hidden_size ?? vc.embed_dim ?? vc.width;
  if (!(hidden > 0)) return undefined;
  const merge = vc.spatial_merge_size ?? cfg.spatial_merge_size;
  if (vc.temporal_patch_size && merge > 0) return { patches: 16384 * merge * merge, tokens: 16384, hidden };
  const soft = cfg.vision_soft_tokens_per_image ?? vc.default_output_length;
  if (soft > 0 && vc.pooling_kernel_size > 0) return { patches: soft * vc.pooling_kernel_size ** 2, tokens: soft, hidden };
  const size = Array.isArray(vc.image_size) ? vc.image_size[0] : vc.image_size;
  const patch = vc.patch_size;
  if (!(size > 0) || !(patch > 0)) return undefined;
  const patches = Math.floor(size / patch) ** 2;
  const shuffle = vc.pixel_shuffle_ratio;
  const tokens = cfg.mm_tokens_per_image ?? (merge > 0 ? patches / (merge * merge) : shuffle > 0 ? patches * shuffle * shuffle : patches);
  return tokens > 0 ? { patches, tokens: Math.max(1, Math.round(tokens)), hidden } : undefined;
}

/** The parameter counts read from a config beyond the total: the ACTIVE ones a
 *  token passes through, those in layers only speculative decoding runs, and those
 *  in lookup tables (moe.ts). Called again once a packed checkpoint's total is
 *  known: from the 5.3B elements a Qwen3-Coder AWQ repo reports, its active count
 *  came out 1.76B where 3.3B is right. */
export function countParams(arch: ModelArch, c: any): void {
  const set = (k: "activeParams" | "specParams" | "lookupParams", v: number | undefined) => {
    if (v && v > 0) arch[k] = v;
    else delete arch[k];
  };
  set("activeParams", activeParamsOf(arch, c));
  set("specParams", specParamsOf(arch, c));
  set("lookupParams", lookupParams(textConfig(c)));
  if (lookupOnHost(textConfig(c))) arch.lookupOnHost = true;
  else delete arch.lookupOnHost;
}

/** JSON as Python writes it: NVIDIA's Nemotron-H configs carry a bare `Infinity`
 *  (`time_step_limit`), which JSON.parse rejects, so the whole config was lost. A
 *  bare Infinity or NaN outside a string becomes a number or null. */
export function parseConfigJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(
      text
        .replace(/([:[,]\s*)(-?)Infinity(?=\s*[,\]}])/g, (_m, pre: string, sign: string) => `${pre}${sign}1e308`)
        .replace(/([:[,]\s*)NaN(?=\s*[,\]}])/g, (_m, pre: string) => `${pre}null`),
    );
  }
}

/** Try to read config.json directly (public models). Returns null if gated/missing.
 *  A dropped request, a timeout or a rate limit (429, 5xx) gets one more try: left
 *  alone it put the page on a placeholder architecture, and DeepSeek-V4-Flash came
 *  out as a 32-layer model needing 541 GiB. 401, 403 and 404 (gated or missing) do
 *  not change on a retry. */
async function fetchConfig(hfId: string): Promise<any | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(`${HF}/${hfId}/resolve/main/config.json`, 8000);
      if (res.ok) return parseConfigJson(await res.text());
      if (res.status !== 429 && res.status < 500) return null;
    } catch {
      // a timeout or a network error: try once more
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

/** Detect a Mixture-of-Experts model from config, even when model_type has no
 * "moe" substring (e.g. gpt_oss, deepseek_v3, qwen3_moe use expert-count keys). */
function isMoEFromConfig(cfg: any): boolean {
  const c = textConfig(cfg);
  return (expertCount(c) ?? 0) > 1;
}

/** Map a config.json `quantization_config` to our weight-dtype buckets. */
function dtypeFromQuantConfig(q: any): Dtype | null {
  if (!q) return null;
  const m = String(q.quant_method ?? q.quant_algo ?? "").toLowerCase();
  const bits = q.bits ?? q.w_bit ?? q.weight_bits;
  if (m === "awq" || m === "gptq" || m === "gptqmodel") return bits === 8 ? "int8" : "int4";
  if (m.includes("bitsandbytes") || m === "bnb") return q.load_in_8bit ? "int8" : "int4";
  // 4-bit float families (MXFP4 in gpt-oss, NVFP4 in TensorRT/RedHat repos).
  if (m.includes("fp4")) return "int4";
  // compressed-tensors, and ModelOpt's MIXED_PRECISION: every group. The narrowest
  // format holds the bulk — nvidia's Qwen3.6-35B-A3B-NVFP4 keeps attention in FP8
  // (group_0) and its experts in NVFP4, and read by its first group it came out FP8.
  const groups = q.config_groups;
  if (groups && typeof groups === "object") {
    let pick: Dtype | null = null;
    let fewest = Infinity;
    for (const g of Object.values(groups) as any[]) {
      const w = g?.weights;
      if (typeof w?.num_bits !== "number" || w.num_bits >= fewest) continue;
      const d: Dtype | null = w.num_bits <= 4 ? "int4" : w.num_bits === 8 ? (String(w.type ?? "").toLowerCase() === "float" ? "fp8" : "int8") : null;
      if (d) [pick, fewest] = [d, w.num_bits];
    }
    if (pick) return pick;
  }
  if (m.includes("fp8")) return "fp8";
  if (bits === 8) return "int8";
  if (bits === 4 || bits === 3) return "int4";
  return null;
}

/** The precision a GGUF repo's name gives its files. Q8_0 takes 8.5 bits a parameter,
 *  F16 and F32 are not quantized. Q6_K (6.6 bits) and Q5_K_M (5.7) fall between the two
 *  sizes there are: they count as INT8, because at INT4's 4.25 bits a model that does
 *  not fit would be said to. The smallest one counts when the name lists several. */
function dtypeFromGgufTag(s: string): Dtype | null {
  const bits = [...s.matchAll(/(?:^|[-_.\/])i?q([1-8])(?=[-_.]|$)/g)].map((m) => Number(m[1]));
  if (bits.length) return Math.min(...bits) >= 5 ? "int8" : "int4";
  const float = /(?:^|[-_.\/])(bf16|f16|fp16|f32|fp32)(?=[-_.]|$)/.exec(s)?.[1];
  return float ? (float === "bf16" ? "bf16" : float.endsWith("16") ? "fp16" : "fp32") : null;
}

/** Detect quantization from the repo id (GGUF / name-tagged repos). */
function dtypeFromName(id: string): Dtype | null {
  const s = id.toLowerCase();
  if (/fp8/.test(s)) return "fp8";
  if (/gguf/.test(s) && !/fp4/.test(s)) {
    const gguf = dtypeFromGgufTag(s);
    if (gguf) return gguf;
  }
  if (/(nvfp4|mxfp4|fp4|w4a16|awq|gptq|[-_.]int4|4[-_.]?bit|gguf|q4|q3|q2)/.test(s)) return "int4";
  if (/(w8a8|w8a16|[-_.]int8|8[-_.]?bit|q8)/.test(s)) return "int8";
  return null;
}

/** Families vLLM refuses to run in FP16 (vllm/config/model.py, _FLOAT16_NOT_SUPPORTED_MODELS). */
const NO_FP16 = new Set(["gemma2", "gemma3", "gemma3_text", "glm4"]);

/** The precision vLLM 0.31.0 loads float32 weights in under --dtype auto
 *  (_resolve_auto_dtype): FP16 for a pooling model, else BF16, the first type its
 *  platform supports. A model pools when it is a Sentence Transformers repo or its
 *  class says so (_get_default_runner_type, _SUFFIX_TO_DEFAULTS). */
function downcastFloat32(cfg: any, files?: string[]): Dtype {
  const cls = String(cfg?.architectures?.[0] ?? "");
  const pools =
    files?.includes("modules.json") ||
    (!/(ForCausalLM|ForConditionalGeneration|ChatModel|LMHeadModel)$/.test(cls) &&
      /(ForTextEncoding|Classification|ForRewardModeling|Model)$/.test(cls));
  return pools && !NO_FP16.has(String(cfg?.model_type ?? "")) ? "fp16" : "bf16";
}

/** The dtype a config declares: torch_dtype, or dtype as Transformers v5 writes it. */
function configDtype(cfg: any): string {
  const t = cfg?.text_config;
  return String(t?.torch_dtype ?? t?.dtype ?? cfg?.torch_dtype ?? cfg?.dtype ?? "").toLowerCase();
}

/** Effective weight precision to preselect in the sizing controls. Priority:
 * quantization_config → repo-id tag → torch_dtype → safetensors dtype. */
function detectWeightDtype(id: string, cfg: any, paramDtype?: string, files?: string[]): Dtype | undefined {
  // A GGUF repo ships its base model's config, FP8 quantization block and all; its
  // files are the GGUF quant its name says (DeepSeek-V3-0324-GGUF came out at 671 GB).
  if (/gguf/i.test(id)) {
    const fromName = dtypeFromName(id);
    if (fromName) return fromName;
  }
  const q = cfg?.quantization_config ?? cfg?.text_config?.quantization_config;
  const fromQ = dtypeFromQuantConfig(q);
  if (fromQ) return fromQ;
  const fromName = dtypeFromName(id);
  if (fromName) return fromName;
  const td = configDtype(cfg);
  if (td.includes("bfloat16")) return "bf16";
  if (td.includes("float16")) return "fp16";
  if (td.includes("float8")) return "fp8";
  if (td.includes("float32")) return downcastFloat32(cfg, files);
  const pd = String(paramDtype ?? "").toLowerCase();
  if (pd.includes("bf16") || pd.includes("bfloat16")) return "bf16";
  if (pd === "f16" || pd.includes("float16") || pd === "fp16") return "fp16";
  if (pd.includes("f8") || pd.includes("fp8")) return "fp8";
  if (pd === "i8" || pd === "int8") return "int8";
  if (pd === "f32" && cfg) return downcastFloat32(cfg, files);
  return undefined;
}

/** KV-cache precision is a serving choice, NOT a model property — so we only
 * preselect it when the model explicitly ships an FP8 KV-cache calibration
 * (`quantization_config.kv_cache_scheme`). Otherwise it stays the user's default. */
function detectKvDtype(cfg: any, hfQuant?: any): Dtype | undefined {
  // vLLM's own default under --kv-cache-dtype auto (torch_utils.py): a ModelOpt
  // checkpoint's kv_cache_quant_algo FP8 (config.json or hf_quant_config.json)
  // turns the cache to FP8. A compressed-tensors kv_cache_scheme does not: the
  // cache stays in the model's dtype unless fp8 is asked for.
  const q = cfg?.quantization_config ?? cfg?.text_config?.quantization_config;
  const algo = q?.kv_cache_quant_algo ?? hfQuant?.quantization?.kv_cache_quant_algo ?? hfQuant?.kv_cache_quant_algo;
  if (typeof algo === "string" && /fp8/i.test(algo)) return "fp8";
  return undefined;
}

/** ModelOpt keeps its quantization settings in hf_quant_config.json beside config.json. */
async function fetchHfQuantConfig(hfId: string): Promise<any | null> {
  try {
    const res = await fetchWithTimeout(`${HF}/${hfId}/resolve/main/hf_quant_config.json`, 8000);
    return res.ok ? parseConfigJson(await res.text()) : null;
  } catch {
    return null;
  }
}

/** A checkpoint that ships quantized is sized by its own files, which hold the
 *  scales and the layers left in 16-bit that a per-parameter estimate misses: a
 *  third of Qwen2.5-7B-Instruct-AWQ's 5.2 GiB. For packed 4-bit formats the Hub's
 *  count is of stored elements, not parameters — 40.6 billion for an NVFP4 Llama
 *  3.3 70B — so when the files hold more than 0.8 bytes per counted parameter, a
 *  4-bit checkpoint takes its parameter count from its base model. */
async function sizeShipped(arch: ModelArch, info: HfModelInfo | null, dtype: Dtype | undefined, c: any): Promise<void> {
  const files = info?.weightFileBytes;
  if (!files || (dtype !== "int4" && dtype !== "int8" && dtype !== "fp8")) return;
  // A tied head stored anyway sits in the files in 16-bit beside the quantized
  // layers (Qwen3-0.6B-FP8: 311M BF16 elements, the embedding twice); vLLM skips it.
  const bytes = files - 2 * (info?.numParams ? storedTiedHead(arch, c, info.numParams) : 0);
  arch.shipped = { dtype, bytes, ...(info?.specFileBytes ? { spec: info.specFileBytes } : {}) };
  if (dtype === "int4" && arch.numParams > 0 && bytes / arch.numParams > 0.8) {
    const base = info?.baseModel ? await fetchModelInfo(info.baseModel).catch(() => null) : null;
    const baseParams = base?.numParams ? base.numParams - storedTiedHead(arch, c, base.numParams) : 0;
    if (baseParams > arch.numParams) arch.numParams = baseParams;
    else {
      // No base model to ask (RedHatAI's Llama-3.3-70B NVFP4 names one that does not
      // exist): unpack the stored elements instead.
      const unpacked = unpackedParams(info?.dtypeParams);
      if (unpacked && unpacked > arch.numParams) arch.numParams = unpacked;
    }
  }
}

/** Parameters an FP4 checkpoint holds, from the elements it stores: two FP4 values
 *  to a byte (U8), plus the 16- and 32-bit tensors kept whole. Its block scales are
 *  F8 beside them and are left out: RedHatAI's Llama-3.3-70B NVFP4 stores 34.2B U8,
 *  2.1B BF16 and 4.3B F8 scales, 70.55B parameters. The Hub's count of 4-bit
 *  integers packed in I32 does not add up the same way across repos, so it is not
 *  unpacked. undefined when there is no U8. */
export function unpackedParams(dtypeParams: Record<string, number> | undefined): number | undefined {
  const u8 = dtypeParams?.U8;
  if (!u8 || u8 <= 0) return undefined;
  let n = u8 * 2;
  for (const [k, v] of Object.entries(dtypeParams!)) if (/^(BF16|F16|F32)$/.test(k) && typeof v === "number") n += v;
  return n;
}

/** The largest safetensors index read to see which speculative layers a checkpoint
 *  ships: Qwen3.5's run to 0.2 MB and GLM-4.5-Air's to 1.7 MB. DeepSeek-V3's 8.9 MB
 *  and GLM-5's 5.4 MB would be downloaded with every pick of the model, so they stay unread. */
const SPEC_INDEX_MAX_BYTES = 2_000_000;

/** The layers a GGUF file holds, from the metadata its first bytes carry: the
 *  architecture's block_count, which counts the speculative layers when they are in
 *  the file (unsloth's Qwen3.6-35B-A3B-MTP-GGUF says 41, its plain one 40).
 *  undefined when `bytes` is not GGUF or ends before the count. */
export function ggufBlockCount(bytes: ArrayBuffer): number | undefined {
  const v = new DataView(bytes);
  const size: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
  let at = 24; // magic, version, tensor count, metadata count
  const long = () => {
    at += 8;
    return Number(v.getBigUint64(at - 8, true));
  };
  const word = () => {
    at += 4;
    return v.getUint32(at - 4, true);
  };
  const skip = (n: number) => {
    at += n;
  };
  try {
    if (v.getUint32(0, true) !== 0x46554747) return undefined; // "GGUF"
    for (let left = Number(v.getBigUint64(16, true)); left > 0; left--) {
      const n = long();
      const key = new TextDecoder().decode(new Uint8Array(bytes, at, n));
      at += n;
      const type = word();
      if (key.endsWith(".block_count") && (type === 4 || type === 5)) return word();
      if (type === 8) skip(long());
      else if (type === 9) {
        const item = word();
        const count = long();
        if (item === 8) for (let i = 0; i < count; i++) skip(long());
        else if (size[item]) skip(count * size[item]);
        else return undefined;
      } else if (size[type]) skip(size[type]);
      else return undefined;
    }
  } catch {
    /* the bytes end here */
  }
  return undefined;
}

/** ggufBlockCount of a repo's first model file; undefined when it cannot be read. */
async function fetchGgufBlocks(hfId: string, files: string[]): Promise<number | undefined> {
  const file = files.filter((f) => f.endsWith(".gguf") && !/^(mmproj|mtp|imatrix)/i.test(f.split("/").pop()!)).sort()[0];
  if (!file) return undefined;
  try {
    const url = `${HF}/${hfId}/resolve/main/${file.split("/").map(encodeURIComponent).join("/")}`;
    const res = await fetchWithTimeout(url, 8000, { headers: { Range: "bytes=0-65535" } });
    if (res.status === 206) return ggufBlockCount(await res.arrayBuffer());
    void res.body?.cancel(); // the whole file: tens of GB
  } catch {
    /* unread */
  }
  return undefined;
}

/** Whether a checkpoint ships none of the speculative-decoding layers its config
 *  declares. A GGUF repo's files say so in their layer count: most leave the layers
 *  out, and DeepSeek-V4.1-Flash-1017-GGUF came out 12 GiB short at FP8. Otherwise true only when its safetensors index was read and names no tensor of
 *  them (tensors.ts, specTensors). vllm-sr/d3-ultra declares one MTP layer and its
 *  index has no mtp.* tensor. An index too large to read, or one that does not load,
 *  leaves the layers out as the config says. */
async function specLayersMissing(hfId: string, info: HfModelInfo | null, numLayers: number): Promise<boolean> {
  if (info?.files && !info.dtypeParams && info.files.some((f) => f.endsWith(".gguf"))) {
    return (await fetchGgufBlocks(hfId, info.files)) === numLayers;
  }
  const size = info?.indexBytes;
  if (!size || size > SPEC_INDEX_MAX_BYTES) return false;
  try {
    const res = await fetchWithTimeout(`${HF}/${hfId}/resolve/main/model.safetensors.index.json`, 8000);
    if (!res.ok) return false;
    const names = Object.keys((await res.json())?.weight_map ?? {});
    return names.length > 0 && specTensors(digestTensors(names), numLayers).tensors === 0;
  } catch {
    return false;
  }
}

/** Tasks an engine like vLLM serves a model for: generating, or embedding and scoring. */
const ENGINE_TASKS = new Set([
  "text-generation", "text2text-generation", "image-text-to-text", "image-to-text", "any-to-any", "visual-question-answering",
  "video-text-to-text", "audio-text-to-text", "automatic-speech-recognition", "translation", "summarization",
  "feature-extraction", "sentence-similarity", "text-ranking",
]);
const GENERATOR = /For(CausalLM|ConditionalGeneration)$|LMHeadModel$/;

/** The class a repository's own code runs it with, when that code is its runtime:
 *  Transformers' AutoModel points at a class the repository ships, no class it names
 *  is a generator, and its task is neither generating nor embedding.
 *  vllm-sr/d3-ultra (modeling_d3.D3Model, zero-shot-classification) answers questions
 *  with a readout over one forward pass, with no vLLM in its runtime; ChatGLM3's
 *  AutoModel is its own ChatGLMForConditionalGeneration, a generator. */
export function ownRuntime(cfg: any, pipelineTag: string | undefined): string | undefined {
  const map = cfg?.auto_map;
  const cls = map?.AutoModel;
  if (typeof cls !== "string" || !/^[\w./-]{1,128}$/.test(cls) || !pipelineTag || ENGINE_TASKS.has(pipelineTag)) return undefined;
  const archs: unknown[] = Array.isArray(cfg?.architectures) ? cfg.architectures : [];
  const named = [...Object.values(map), ...archs].filter((x): x is string => typeof x === "string");
  return named.some((x) => GENERATOR.test(x)) ? undefined : cls;
}

/** Whether a repo ships a PEFT adapter's files. Not proof that it is only an adapter:
 *  some hold the merged model beside it (don0ox1/Qwen3-8B-Roleplay-CN-v7), so the
 *  parameter count decides (resolveModel). */
const hasAdapterFiles = (info: HfModelInfo | null) =>
  Boolean(info?.files?.some((f) => f === "adapter_config.json" || /^adapter_model\./.test(f)));

/** Parameters in a repo's top-level PyTorch weights, for one the Hub gives no count for
 *  (BAAI/bge-m3 has no safetensors): their bytes over the declared precision's. 0 when
 *  the config declares none, or the weights are quantized. */
function paramsFromBin(info: HfModelInfo | null, cfg: any): number {
  const bytes = info?.binFileBytes;
  const td = configDtype(cfg);
  const per = td.includes("float32") ? 4 : td.includes("float16") ? 2 : 0;
  return bytes && per && !(cfg?.quantization_config ?? cfg?.text_config?.quantization_config) ? Math.round(bytes / per) : 0;
}

/**
 * Full resolution pipeline:
 *  1. metadata (param count, gated) — always works
 *  2. live config.json for architecture — works for public models
 *  3. bundled DB fallback — covers popular gated models
 */
export async function resolveModel(hfId: string): Promise<ResolvedModel> {
  return resolveFrom(hfId, []);
}

/** `adapters`: the adapter repos that led here, so two that name each other end. */
async function resolveFrom(hfId: string, adapters: string[]): Promise<ResolvedModel> {
  const known = findKnownByHfId(hfId);
  const [info, cfg] = await Promise.all([
    fetchModelInfo(hfId).catch(() => null),
    fetchConfig(hfId),
  ]);

  const gated = info?.gated ?? Boolean(known?.gated);
  let numParams =
    info?.numParams ?? known?.numParams ?? (paramsFromName(hfId) || paramsFromBin(info, cfg));
  const tags = info?.tags ?? [];
  const pipelineTag = info?.pipelineTag;
  const weightDtype = detectWeightDtype(hfId, cfg, info?.paramDtype, info?.files);
  const hfQuant = info?.files?.includes("hf_quant_config.json") ? await fetchHfQuantConfig(hfId) : null;
  const kvDtype = detectKvDtype(cfg, hfQuant);
  const security = info
    ? buildSecuritySummary({ repoStatus: info.securityRepoStatus, files: info.files, cfg, gated })
    : undefined;

  // An adapter is served on its base model, so it is sized as the base: the Hub's count
  // is the adapter's own 50M parameters (dymoo's Qwen4-35B LoRA came out at 0.09 GiB).
  // One that counts half the base or more holds the merged model.
  if (info?.baseModel && hasAdapterFiles(info) && !adapters.includes(info.baseModel.toLowerCase())) {
    const base = await resolveFrom(info.baseModel, [...adapters, hfId.toLowerCase()]);
    const whole = base.numParams || paramsFromName(hfId);
    if (!info.numParams || info.numParams < whole / 2) {
      if (base.arch) return { ...base, hfId, gated, source: "base", tags, pipelineTag, warningKey: "archFromBase", info, security };
      numParams = whole;
    }
  }

  if (cfg) {
    const arch = archFromConfig(cfg, numParams || known?.numParams || 0);
    if (arch && arch.numParams > 0) {
      const counted = arch.numParams;
      await sizeShipped(arch, info, weightDtype, textConfig(cfg));
      // A packed checkpoint's total was corrected: count the rest from it.
      if (arch.numParams !== counted) countParams(arch, textConfig(cfg));
      // Speculative layers the files do not ship are not left out: d3-ultra's BF16
      // weights came out 47.91 GiB where its files hold 48.59.
      if (arch.specParams && (await specLayersMissing(hfId, info, arch.numLayers))) {
        countParams(arch, withoutSpecLayers(textConfig(cfg), arch.numLayers));
      }
      // Its own code is its runtime: the pages say the figures assume vLLM.
      const own = ownRuntime(cfg, pipelineTag);
      if (own) arch.ownRuntime = own;
      // A preset's active count comes from its model card; prefer it to the estimate.
      if (known?.activeParams) arch.activeParams = known.activeParams;
      const modelType = textConfig(cfg)?.model_type ?? cfg.model_type ?? info?.modelType;
      return {
        hfId,
        arch,
        numParams: arch.numParams,
        gated,
        source: "config",
        modelType,
        isMoE: (modelType ?? "").includes("moe") || isMoEFromConfig(cfg) || known?.isMoE,
        tags,
        pipelineTag,
        weightDtype,
        kvDtype,
        info,
        cfg,
        security,
      };
    }
  }

  // GGUF / quantized repos have no own config — borrow the base model's
  // architecture (params still come from this repo's gguf/safetensors size).
  if (info?.baseModel && info.baseModel.toLowerCase() !== hfId.toLowerCase()) {
    const baseCfg = await fetchConfig(info.baseModel);
    if (baseCfg) {
      const arch = archFromConfig(baseCfg, numParams || 0);
      if (arch && arch.numParams > 0) {
        if (arch.specParams && (await specLayersMissing(hfId, info, arch.numLayers))) {
          countParams(arch, withoutSpecLayers(textConfig(baseCfg), arch.numLayers));
        }
        const knownBase = findKnownByHfId(info.baseModel);
        if (knownBase?.activeParams && arch.activeParams) arch.activeParams = knownBase.activeParams;
        const modelType = textConfig(baseCfg)?.model_type ?? baseCfg.model_type ?? info?.modelType;
        return {
          hfId,
          arch,
          numParams: arch.numParams,
          gated,
          source: "base",
          modelType,
          isMoE: (modelType ?? "").includes("moe") || isMoEFromConfig(baseCfg) || known?.isMoE,
          tags,
          pipelineTag,
          weightDtype: detectWeightDtype(hfId, baseCfg, info?.paramDtype, info?.files),
          kvDtype: detectKvDtype(baseCfg),
          warningKey: "archFromBase",
          info,
          cfg: baseCfg,
          security,
        };
      }
    }
  }

  if (known) {
    // Use bundled dims; prefer the live param count when we have it.
    return {
      hfId,
      arch: { ...known, numParams: numParams || known.numParams },
      numParams: numParams || known.numParams,
      gated,
      source: "bundled",
      modelType: info?.modelType ?? known.family.toLowerCase(),
      isMoE: known.isMoE,
      tags,
      pipelineTag,
      weightDtype,
      kvDtype,
      warningKey: gated ? "gatedBundled" : undefined,
      info,
      cfg,
      security,
    };
  }

  // A repo built on a gated base (bartowski's GGUFs of Llama): the base's bundled entry.
  const knownBase = info?.baseModel ? findKnownByHfId(info.baseModel) : undefined;
  if (knownBase) {
    return {
      hfId,
      arch: { ...knownBase, numParams: numParams || knownBase.numParams },
      numParams: numParams || knownBase.numParams,
      gated,
      source: "bundled",
      modelType: info?.modelType ?? knownBase.family.toLowerCase(),
      isMoE: knownBase.isMoE,
      tags,
      pipelineTag,
      weightDtype,
      kvDtype,
      warningKey: "archFromBase",
      info,
      cfg,
      security,
    };
  }

  // Still nothing: the config as Unsloth republishes it, ungated (decision K15 of
  // the 2026-10-15 audit: a public mirror's config.json is read, nothing else).
  // Gemma 3, Llama 3.1 70B, Llama 4 and Gemma 3n had been sized on a 32-layer
  // placeholder: Gemma 3 1B's cache 17x too large, Llama 3.1 70B's 2.5x too small.
  // Only for a gated repo, or for the base model a repo names when its own config
  // could not be read: a public repo's failure is not the gate, and a repo of the
  // same name under unsloth/ need not be the same model.
  for (const id of [...(gated ? mirrorIds(hfId) : []), ...(info?.baseModel ? mirrorIds(info.baseModel) : [])]) {
    const mirrorCfg = await fetchConfig(id);
    const arch = mirrorCfg ? archFromConfig(mirrorCfg, numParams || 0) : null;
    if (!arch || !(arch.numParams > 0)) continue;
    const modelType = textConfig(mirrorCfg)?.model_type ?? mirrorCfg.model_type ?? info?.modelType;
    return {
      hfId,
      arch,
      numParams: arch.numParams,
      gated,
      source: "base",
      modelType,
      isMoE: (modelType ?? "").includes("moe") || isMoEFromConfig(mirrorCfg),
      tags,
      pipelineTag,
      weightDtype: detectWeightDtype(hfId, mirrorCfg, info?.paramDtype, info?.files),
      kvDtype: detectKvDtype(mirrorCfg),
      warningKey: "archFromMirror",
      mirror: id,
      info,
      cfg: mirrorCfg,
      security,
    };
  }

  return {
    hfId,
    arch: null,
    numParams,
    gated,
    source: "partial",
    modelType: info?.modelType,
    tags,
    pipelineTag,
    weightDtype,
    kvDtype,
    warningKey: gated ? "gatedUnknown" : "configFailed",
    info,
    cfg,
    security,
  };
}
