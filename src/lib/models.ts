import type { ModelArch } from "./calc";

// Curated architecture database. Serves two purposes:
//   1. Quick-pick presets in the UI.
//   2. Fallback architecture for GATED models (Llama, Gemma, some Mistral)
//      whose config.json returns 401 from the browser. These values are
//      public knowledge published in each model's documentation.
//
// `hfId` lets us match a searched/entered HF repo id against a known arch.

export interface KnownModel extends ModelArch {
  id: string;
  displayName: string;
  family: string;
  /** Hugging Face repo id this entry corresponds to. */
  hfId: string;
  gated?: boolean;
  isMoE?: boolean;
}

export const KNOWN_MODELS: KnownModel[] = [
  // ---- Meta Llama (gated) ----
  {
    id: "llama-3.2-1b", displayName: "Llama 3.2 1B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.2-1B-Instruct",
    gated: true, numParams: 1.236e9, numLayers: 16, hiddenSize: 2048, intermediateSize: 8192, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 64, vocabSize: 128256, maxContext: 131072,
    tieEmbeddings: true,
    transformersBackend: true,
  },
  {
    id: "llama-3.2-3b", displayName: "Llama 3.2 3B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.2-3B-Instruct",
    gated: true, numParams: 3.213e9, numLayers: 28, hiddenSize: 3072, intermediateSize: 8192, numAttentionHeads: 24, numKeyValueHeads: 8, headDim: 128, vocabSize: 128256, maxContext: 131072,
    tieEmbeddings: true,
    transformersBackend: true,
  },
  {
    id: "llama-3.1-8b", displayName: "Llama 3.1 8B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.1-8B-Instruct",
    gated: true, numParams: 8.03e9, numLayers: 32, hiddenSize: 4096, intermediateSize: 14336, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, vocabSize: 128256, maxContext: 131072,
    transformersBackend: true,
  },
  {
    id: "llama-3.3-70b", displayName: "Llama 3.3 70B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.3-70B-Instruct",
    gated: true, numParams: 70.55e9, numLayers: 80, hiddenSize: 8192, intermediateSize: 28672, numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 128, vocabSize: 128256, maxContext: 131072,
    transformersBackend: true,
  },
  {
    // Added 2026-10-15 (audit B6), from Unsloth's public copy of the config: the
    // gated repo had been sized on a 32-layer placeholder, 2.5x short.
    id: "llama-3.1-70b", displayName: "Llama 3.1 70B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.1-70B-Instruct",
    gated: true, numParams: 70553706496, numLayers: 80, hiddenSize: 8192, intermediateSize: 28672, numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 128, vocabSize: 128256, maxContext: 131072,
    transformersBackend: true,
  },
  {
    // "17B active, 109B total" — model card. Every layer routes to 1 of 16 experts
    // beside a shared one. Its chunked local attention (attention_chunk_size 8192)
    // turns vLLM 0.31's hybrid KV manager off, so every layer keeps the whole context.
    id: "llama-4-scout", displayName: "Llama 4 Scout 17B-16E Instruct", family: "Llama", hfId: "meta-llama/Llama-4-Scout-17B-16E-Instruct",
    gated: true, isMoE: true, numParams: 108641793536, activeParams: 17e9, numLayers: 48, hiddenSize: 5120, intermediateSize: 8192,
    numAttentionHeads: 40, numKeyValueHeads: 8, headDim: 128, vocabSize: 202048, maxContext: 10485760,
    numExperts: 16, expertsPerToken: 1, moeIntermediateSize: 8192, vision: { patches: 576, tokens: 144, hidden: 1408 },
  },
  {
    id: "llama-3.1-405b", displayName: "Llama 3.1 405B Instruct", family: "Llama", hfId: "meta-llama/Llama-3.1-405B-Instruct",
    gated: true, numParams: 405.85e9, numLayers: 126, hiddenSize: 16384, intermediateSize: 53248, numAttentionHeads: 128, numKeyValueHeads: 8, headDim: 128, vocabSize: 128256, maxContext: 131072,
    transformersBackend: true,
  },

  // ---- Mistral ----
  {
    id: "mistral-7b-v0.3", displayName: "Mistral 7B Instruct v0.3", family: "Mistral", hfId: "mistralai/Mistral-7B-Instruct-v0.3",
    numParams: 7.248e9, numLayers: 32, hiddenSize: 4096, intermediateSize: 14336, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, vocabSize: 32768, maxContext: 32768,
  },
  {
    id: "mistral-nemo-12b", displayName: "Mistral Nemo 12B Instruct", family: "Mistral", hfId: "mistralai/Mistral-Nemo-Instruct-2407",
    numParams: 12.25e9, numLayers: 40, hiddenSize: 5120, intermediateSize: 14336, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, vocabSize: 131072, maxContext: 131072,
  },
  {
    id: "mixtral-8x7b", displayName: "Mixtral 8x7B Instruct", family: "Mistral", hfId: "mistralai/Mixtral-8x7B-Instruct-v0.1",
    isMoE: true, numParams: 46.7e9, activeParams: 12.9e9, numLayers: 32, hiddenSize: 4096, intermediateSize: 14336, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, vocabSize: 32000, maxContext: 32768,
    numExperts: 8, expertsPerToken: 2,
  },
  {
    id: "mixtral-8x22b", displayName: "Mixtral 8x22B Instruct", family: "Mistral", hfId: "mistralai/Mixtral-8x22B-Instruct-v0.1",
    isMoE: true, numParams: 140.6e9, activeParams: 39e9, numLayers: 56, hiddenSize: 6144, intermediateSize: 16384, numAttentionHeads: 48, numKeyValueHeads: 8, headDim: 128, vocabSize: 32768, maxContext: 65536,
    numExperts: 8, expertsPerToken: 2,
  },

  // ---- Google Gemma (gated) ----
  {
    id: "gemma-2-9b", displayName: "Gemma 2 9B IT", family: "Gemma", hfId: "google/gemma-2-9b-it",
    gated: true, numParams: 9.24e9, numLayers: 42, hiddenSize: 3584, intermediateSize: 14336, numAttentionHeads: 16, numKeyValueHeads: 8, headDim: 256, vocabSize: 256000, maxContext: 8192,
    tieEmbeddings: true, slidingLayers: 21, slidingWindow: 4096,
  },
  {
    id: "gemma-2-27b", displayName: "Gemma 2 27B IT", family: "Gemma", hfId: "google/gemma-2-27b-it",
    gated: true, numParams: 27.2e9, numLayers: 46, hiddenSize: 4608, intermediateSize: 36864, numAttentionHeads: 32, numKeyValueHeads: 16, headDim: 128, vocabSize: 256000, maxContext: 8192,
    tieEmbeddings: true, slidingLayers: 23, slidingWindow: 4096,
  },
  // Added 2026-10-15 (audit B6): gated, so the app had sized them on a 32-layer
  // placeholder. Read from Unsloth's public copies of the configs; parameter
  // counts are the Hub's for Google's repos (the vision tower included), and the
  // vision encoder as visionEncoder (hf.ts) reads it there.
  {
    id: "gemma-3-1b", displayName: "Gemma 3 1B IT", family: "Gemma", hfId: "google/gemma-3-1b-it",
    gated: true, numParams: 999885952, numLayers: 26, hiddenSize: 1152, intermediateSize: 6912, numAttentionHeads: 4, numKeyValueHeads: 1, headDim: 256, vocabSize: 262144, maxContext: 32768,
    tieEmbeddings: true, slidingLayers: 22, slidingWindow: 512,
  },
  {
    id: "gemma-3-4b", displayName: "Gemma 3 4B IT", family: "Gemma", hfId: "google/gemma-3-4b-it",
    gated: true, numParams: 4300079472, numLayers: 34, hiddenSize: 2560, intermediateSize: 10240, numAttentionHeads: 8, numKeyValueHeads: 4, headDim: 256, vocabSize: 262208, maxContext: 131072,
    tieEmbeddings: true, slidingLayers: 29, slidingWindow: 1024, vision: { patches: 4096, tokens: 256, hidden: 1152 },
  },
  {
    id: "gemma-3-12b", displayName: "Gemma 3 12B IT", family: "Gemma", hfId: "google/gemma-3-12b-it",
    gated: true, numParams: 12187325040, numLayers: 48, hiddenSize: 3840, intermediateSize: 15360, numAttentionHeads: 16, numKeyValueHeads: 8, headDim: 256, vocabSize: 262208, maxContext: 131072,
    tieEmbeddings: true, slidingLayers: 40, slidingWindow: 1024, vision: { patches: 4096, tokens: 256, hidden: 1152 },
  },
  {
    id: "gemma-3-27b", displayName: "Gemma 3 27B IT", family: "Gemma", hfId: "google/gemma-3-27b-it",
    gated: true, numParams: 27432406640, numLayers: 62, hiddenSize: 5376, intermediateSize: 21504, numAttentionHeads: 32, numKeyValueHeads: 16, headDim: 128, vocabSize: 262208, maxContext: 131072,
    tieEmbeddings: true, slidingLayers: 52, slidingWindow: 1024, vision: { patches: 4096, tokens: 256, hidden: 1152 },
  },

  // ---- Qwen (public — also useful as presets) ----
  {
    id: "qwen2.5-0.5b", displayName: "Qwen2.5 0.5B Instruct", family: "Qwen", hfId: "Qwen/Qwen2.5-0.5B-Instruct",
    numParams: 0.494e9, numLayers: 24, hiddenSize: 896, intermediateSize: 4864, numAttentionHeads: 14, numKeyValueHeads: 2, headDim: 64, vocabSize: 151936, maxContext: 32768,
    tieEmbeddings: true,
    transformersBackend: true,
  },
  {
    id: "qwen2.5-7b", displayName: "Qwen2.5 7B Instruct", family: "Qwen", hfId: "Qwen/Qwen2.5-7B-Instruct",
    numParams: 7.616e9, numLayers: 28, hiddenSize: 3584, intermediateSize: 18944, numAttentionHeads: 28, numKeyValueHeads: 4, headDim: 128, vocabSize: 152064, maxContext: 32768,
    transformersBackend: true,
  },
  {
    id: "qwen2.5-14b", displayName: "Qwen2.5 14B Instruct", family: "Qwen", hfId: "Qwen/Qwen2.5-14B-Instruct",
    numParams: 14.77e9, numLayers: 48, hiddenSize: 5120, intermediateSize: 13824, numAttentionHeads: 40, numKeyValueHeads: 8, headDim: 128, vocabSize: 152064, maxContext: 32768,
    transformersBackend: true,
  },
  {
    id: "qwen2.5-32b", displayName: "Qwen2.5 32B Instruct", family: "Qwen", hfId: "Qwen/Qwen2.5-32B-Instruct",
    numParams: 32.76e9, numLayers: 64, hiddenSize: 5120, intermediateSize: 27648, numAttentionHeads: 40, numKeyValueHeads: 8, headDim: 128, vocabSize: 152064, maxContext: 32768,
    transformersBackend: true,
  },
  {
    id: "qwen2.5-72b", displayName: "Qwen2.5 72B Instruct", family: "Qwen", hfId: "Qwen/Qwen2.5-72B-Instruct",
    numParams: 72.7e9, numLayers: 80, hiddenSize: 8192, intermediateSize: 29568, numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 128, vocabSize: 152064, maxContext: 32768,
    transformersBackend: true,
  },

  // ---- Microsoft Phi (public) ----
  {
    id: "phi-3-mini", displayName: "Phi-3 mini 4k", family: "Phi", hfId: "microsoft/Phi-3-mini-4k-instruct",
    numParams: 3.82e9, numLayers: 32, hiddenSize: 3072, intermediateSize: 8192, numAttentionHeads: 32, numKeyValueHeads: 32, headDim: 96, vocabSize: 32064, maxContext: 4096,
    transformersBackend: true,
  },
  // ── Added 2026-09-06 from Hugging Face's own download ranking ────────────
  // Criteria: sizing has to be a real question (so nothing under ~7B), a
  // generative model rather than an embedding or reranker, and the base repo
  // rather than a GGUF/AWQ fork — those carry no config and the app follows
  // base_model anyway. Architectures read from config.json, not typed by hand.
  {
    id: "qwen3-8b", displayName: "Qwen3 8B", family: "Qwen", hfId: "Qwen/Qwen3-8B",
    numParams: 8190735360, numLayers: 36, hiddenSize: 4096, intermediateSize: 12288,
    numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, vocabSize: 151936, maxContext: 40960,
  },
  {
    id: "qwen3-32b", displayName: "Qwen3 32B", family: "Qwen", hfId: "Qwen/Qwen3-32B",
    numParams: 32762123264, numLayers: 64, hiddenSize: 5120, intermediateSize: 25600,
    numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 128, vocabSize: 151936, maxContext: 40960,
  },
  {
    // "30.5B total, 3.3B activated" — model card. activeParams drives the decode
    // estimate, which reads only the active experts per token.
    id: "qwen3-30b-a3b", displayName: "Qwen3 30B A3B", family: "Qwen", hfId: "Qwen/Qwen3-30B-A3B",
    isMoE: true, numParams: 30532122624, activeParams: 3.3e9,
    numLayers: 48, hiddenSize: 2048, intermediateSize: 6144,
    numAttentionHeads: 32, numKeyValueHeads: 4, headDim: 128, vocabSize: 151936, maxContext: 40960,
    numExperts: 128, expertsPerToken: 8, moeIntermediateSize: 768,
  },
  {
    id: "qwen3-coder-30b-a3b", displayName: "Qwen3 Coder 30B A3B", family: "Qwen",
    hfId: "Qwen/Qwen3-Coder-30B-A3B-Instruct",
    isMoE: true, numParams: 30532122624, activeParams: 3.3e9,
    numLayers: 48, hiddenSize: 2048, intermediateSize: 6144,
    numAttentionHeads: 32, numKeyValueHeads: 4, headDim: 128, vocabSize: 151936, maxContext: 262144,
    numExperts: 128, expertsPerToken: 8, moeIntermediateSize: 768,
  },
  {
    id: "qwen2.5-coder-7b", displayName: "Qwen2.5 Coder 7B", family: "Qwen",
    hfId: "Qwen/Qwen2.5-Coder-7B-Instruct",
    numParams: 7615616512, numLayers: 28, hiddenSize: 3584, intermediateSize: 18944,
    numAttentionHeads: 28, numKeyValueHeads: 4, vocabSize: 152064, maxContext: 32768,
    transformersBackend: true,
  },
  {
    // "21B parameters with 3.6B active parameters" — model card.
    id: "gpt-oss-20b", displayName: "gpt-oss 20B", family: "OpenAI", hfId: "openai/gpt-oss-20b",
    isMoE: true, numParams: 20914757184, activeParams: 3.6e9,
    numLayers: 24, hiddenSize: 2880, intermediateSize: 2880,
    numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 64, vocabSize: 201088, maxContext: 131072,
    numExperts: 32, expertsPerToken: 4, slidingLayers: 12, slidingWindow: 128,
    // MXFP4 experts (19.11B parameters at 17/32 byte with their scales), the rest BF16.
    mxfp4: true, shipped: { dtype: "int4", bytes: 13761264768 },
  },
  {
    // "117B parameters with 5.1B active parameters" — model card.
    id: "gpt-oss-120b", displayName: "gpt-oss 120B", family: "OpenAI", hfId: "openai/gpt-oss-120b",
    isMoE: true, numParams: 116829156672, activeParams: 5.1e9,
    numLayers: 36, hiddenSize: 2880, intermediateSize: 2880,
    numAttentionHeads: 64, numKeyValueHeads: 8, headDim: 64, vocabSize: 201088, maxContext: 131072,
    numExperts: 128, expertsPerToken: 4, slidingLayers: 18, slidingWindow: 128,
    // MXFP4 experts (114.66B parameters at 17/32 byte), attention, router and embeddings BF16.
    mxfp4: true, shipped: { dtype: "int4", bytes: 65248815744 },
  },
  {
    // Multi-head latent attention: kvLoraRank + qkRopeHeadDim switch the KV
    // formula. "37B activated for each token" — model card. 684.5B includes 1 MTP
    // speculative layer (~11.0B, left unloaded by vLLM unless asked, matching
    // specParamsOf). QK head dim is qk_nope (128) + qk_rope (64) = 192; v_head_dim = 128.
    id: "deepseek-v3", displayName: "DeepSeek V3", family: "DeepSeek", hfId: "deepseek-ai/DeepSeek-V3",
    isMoE: true, numParams: 684531386000, activeParams: 37e9, specParams: 11010935934,
    numLayers: 61, hiddenSize: 7168, intermediateSize: 18432,
    numAttentionHeads: 128, numKeyValueHeads: 128, headDim: 192, vHeadDim: 128,
    kvLoraRank: 512, qkRopeHeadDim: 64, vocabSize: 129280, maxContext: 163840,
    numExperts: 256, expertsPerToken: 8, moeIntermediateSize: 2048,
  },
  // ── Added 2026-12-19 from Umami external search demand (model-view) ─────
  // Every architecture resolved directly from Hugging Face config.json + Hub
  // metadata via archFromConfig / resolveModel (never typed from rules of thumb).
  {
    id: "qwen3.5-9b", displayName: "Qwen3.5 9B", family: "Qwen", hfId: "Qwen/Qwen3.5-9B",
    numParams: 9653104368, activeParams: 9422229613, specParams: 230874755,
    numLayers: 32, hiddenSize: 4096, intermediateSize: 12288,
    numAttentionHeads: 16, numKeyValueHeads: 4, headDim: 256, vocabSize: 248320, maxContext: 262144,
    tieEmbeddings: false, attnLayers: 8, stateBytesPerSeq: 51511296, stateLayers: 24,
    vision: { patches: 65536, tokens: 16384, hidden: 1152 },
  },
  {
    id: "qwen3.6-35b-a3b", displayName: "Qwen3.6 35B A3B", family: "Qwen", hfId: "Qwen/Qwen3.6-35B-A3B",
    isMoE: true, numParams: 35951822704, activeParams: 3894134993, specParams: 852065951,
    numLayers: 40, hiddenSize: 2048, intermediateSize: 512,
    numAttentionHeads: 16, numKeyValueHeads: 2, headDim: 256, vocabSize: 248320, maxContext: 262144,
    numExperts: 256, expertsPerToken: 8, moeIntermediateSize: 512,
    tieEmbeddings: false, attnLayers: 10, stateBytesPerSeq: 64389120, stateLayers: 30,
    vision: { patches: 65536, tokens: 16384, hidden: 1152 },
  },
  {
    id: "qwen3.8-27b", displayName: "Qwen3.8 27B", family: "Qwen", hfId: "Qwen/Qwen3.8-27B",
    numParams: 27781427952, activeParams: 27393141319, specParams: 388286633,
    numLayers: 64, hiddenSize: 5120, intermediateSize: 17408,
    numAttentionHeads: 24, numKeyValueHeads: 4, headDim: 256, vocabSize: 248320, maxContext: 262144,
    tieEmbeddings: false, attnLayers: 16, stateBytesPerSeq: 153944064, stateLayers: 48,
    vision: { patches: 65536, tokens: 16384, hidden: 1152 },
  },
  {
    id: "qwen3.8-flash-next", displayName: "Qwen3.8 Flash Next", family: "Qwen", hfId: "Qwen/Qwen3.8-Flash-Next",
    isMoE: true, numParams: 179999981459, activeParams: 7760698115, specParams: 2602624144,
    lookupParams: 51200000000, lookupOnHost: true,
    numLayers: 48, hiddenSize: 2560, intermediateSize: 640,
    numAttentionHeads: 24, numKeyValueHeads: 2, headDim: 256, vocabSize: 248320, maxContext: 262144,
    numExperts: 512, expertsPerToken: 10, moeIntermediateSize: 640,
    tieEmbeddings: false, attnLayers: 12, stateBytesPerSeq: 115458048, stateLayers: 36,
    vision: { patches: 65536, tokens: 16384, hidden: 1152 },
  },
  {
    id: "gemma-4-12b", displayName: "Gemma 4 12B IT", family: "Gemma", hfId: "google/gemma-4-12B-it",
    numParams: 11959730224, numLayers: 48, hiddenSize: 3840, intermediateSize: 15360,
    numAttentionHeads: 16, numKeyValueHeads: 8, headDim: 256, vocabSize: 262144, maxContext: 262144,
    tieEmbeddings: true, slidingLayers: 40, slidingWindow: 1024, globalAttn: { kvHeads: 1, headDim: 512 },
  },
  {
    id: "gemma-4-26b-a4b", displayName: "Gemma 4 26B A4B IT", family: "Gemma", hfId: "google/gemma-4-26B-A4B-it",
    isMoE: true, numParams: 25805936206, activeParams: 4395325006,
    numLayers: 30, hiddenSize: 2816, intermediateSize: 2112,
    numAttentionHeads: 16, numKeyValueHeads: 8, headDim: 256, vocabSize: 262144, maxContext: 262144,
    numExperts: 128, expertsPerToken: 8, moeIntermediateSize: 704,
    tieEmbeddings: true, slidingLayers: 25, slidingWindow: 1024, globalAttn: { kvHeads: 2, headDim: 512 },
    vision: { patches: 2520, tokens: 280, hidden: 1152 },
  },
  {
    id: "gemma-4-31b", displayName: "Gemma 4 31B IT", family: "Gemma", hfId: "google/gemma-4-31B-it",
    numParams: 31273088876, numLayers: 60, hiddenSize: 5376, intermediateSize: 21504,
    numAttentionHeads: 32, numKeyValueHeads: 16, headDim: 256, vocabSize: 262144, maxContext: 262144,
    tieEmbeddings: true, slidingLayers: 50, slidingWindow: 1024, globalAttn: { kvHeads: 4, headDim: 512 },
    vision: { patches: 2520, tokens: 280, hidden: 1152 },
  },
  {
    id: "deepseek-v4-flash", displayName: "DeepSeek V4 Flash", family: "DeepSeek", hfId: "deepseek-ai/DeepSeek-V4-Flash",
    isMoE: true, numParams: 290944616402, activeParams: 13823700342, specParams: 6588308060,
    numLayers: 43, hiddenSize: 4096, intermediateSize: 2048,
    numAttentionHeads: 64, numKeyValueHeads: 1, headDim: 512, qkRopeHeadDim: 64,
    vocabSize: 129280, maxContext: 1048576,
    numExperts: 256, expertsPerToken: 6, moeIntermediateSize: 2048, tieEmbeddings: false,
    compressedAttn: { csa: 21, hca: 20, window: 128, indexDim: 128, topk: 512 },
  },
  {
    // Engram lookup tables (196.6B) sit in host RAM rather than GPU VRAM (lookupOnHost).
    id: "deepseek-v4.1-flash", displayName: "DeepSeek V4.1 Flash", family: "DeepSeek", hfId: "deepseek-ai/DeepSeek-V4.1-Flash",
    isMoE: true, numParams: 763205315794, activeParams: 17348730599, specParams: 14154402795,
    lookupParams: 196613849600, lookupOnHost: true,
    numLayers: 40, hiddenSize: 5120, intermediateSize: 2304,
    numAttentionHeads: 64, numKeyValueHeads: 1, headDim: 512, qkRopeHeadDim: 64,
    vocabSize: 129280, maxContext: 1048576,
    numExperts: 384, expertsPerToken: 6, moeIntermediateSize: 2304, tieEmbeddings: false,
    compressedAttn: {
      csa: 0, hca: 0, window: 128, indexDim: 128, topk: 512,
      shared: [
        { ratio: 1, sources: 1, keys: 1, readers: 20, indexers: 5 },
        { ratio: 2, sources: 3, keys: 3, readers: 18, indexers: 3 },
      ],
      cuts: [0, 1, 2, 8, 14, 20],
    },
  },
  {
    id: "kimi-k3", displayName: "Kimi K3", family: "Kimi", hfId: "moonshotai/Kimi-K3",
    isMoE: true, numParams: 2779931837184, activeParams: 100219703310,
    numLayers: 93, hiddenSize: 7168, intermediateSize: 33792,
    numAttentionHeads: 96, numKeyValueHeads: 96, headDim: 192, vHeadDim: 128,
    kvLoraRank: 512, qkRopeHeadDim: 64, vocabSize: 163840, maxContext: 1048576,
    numExperts: 896, expertsPerToken: 16, moeIntermediateSize: 3072, tieEmbeddings: false,
    attnLayers: 24, stateBytesPerSeq: 449372160, stateLayers: 69,
    shipped: { dtype: "int4", bytes: 1560936091448 },
  },
  {
    id: "glm-5.3", displayName: "GLM-5.3", family: "GLM", hfId: "zai-org/GLM-5.3",
    isMoE: true, numParams: 753329940480, activeParams: 41691719550, specParams: 9511731330,
    numLayers: 78, hiddenSize: 6144, intermediateSize: 12288,
    numAttentionHeads: 64, numKeyValueHeads: 64, headDim: 256,
    kvLoraRank: 512, qkRopeHeadDim: 64, vocabSize: 154880, maxContext: 1048576,
    numExperts: 256, expertsPerToken: 8, moeIntermediateSize: 2048, tieEmbeddings: false,
    sparseAttn: { topk: 2048, indexDim: 128, indexLayers: 21 },
    shipped: { dtype: "fp8", bytes: 755632050320 },
  },
];

const byHfId = new Map(KNOWN_MODELS.map((m) => [m.hfId.toLowerCase(), m]));

/**
 * The model the vLLM and fine-tune pages open on, and the meta they show for it
 * without a network round trip.
 *
 * The sizing page no longer opens on it — nor on anything else. A model the app
 * puts in front of every visitor is emitted by people who never chose it and by
 * every crawler that runs JavaScript, and the analytics cannot tell that apart
 * from a deliberate pick. See docs/traffic-report.md; test-invariants.ts pins
 * the blank start.
 *
 * The other two pages still seed it, because they have no useful output without
 * a model. Their rows are therefore still filtered against the historical
 * default list in report-traffic.ts.
 */
export const HERO_MODEL_ID = "Qwen/Qwen2.5-32B-Instruct";
export const HERO_MODEL_TYPE = "qwen2";

export function findKnownByHfId(hfId: string): KnownModel | undefined {
  return byHfId.get(hfId.toLowerCase());
}
