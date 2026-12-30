// Models vLLM 0.36.0 will not load, read from their config.
//
// The sizing follows vLLM's rules, but some architectures it has dropped
// (_PREVIOUSLY_SUPPORTED_MODELS in vllm/model_executor/models/registry.py: Llama
// 3.2 Vision, MiniMax-Text-01/M1, MPT, the first Qwen) and some configs its model
// code cannot build. Their figures still show what the model would hold, beside a
// warning, so nobody plans a deployment that will not start (audit B15).
//
// Also which models it runs as encoders, without a KV cache (encoderOnly), and which
// through Hugging Face Transformers instead of code of its own (transformersBackend).
//
// React-free: hf.ts reads it and the tests run it.

// Configs are free-form JSON.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** Architecture classes vLLM 0.36.0 refuses, with the last release that served them. */
export const VLLM_REMOVED: Record<string, string> = {
  MotifForCausalLM: "0.10.2",
  Phi3SmallForCausalLM: "0.9.2",
  Phi4FlashForCausalLM: "0.10.2",
  Phi4MultimodalForCausalLM: "0.12.0",
  JAISLMHeadModel: "0.22.0",
  InternLM2VEForCausalLM: "0.23.0",
  QWenLMHeadModel: "0.23.0",
  QwenVLForConditionalGeneration: "0.23.0",
  InternLMForCausalLM: "0.23.0",
  DonutForConditionalGeneration: "0.10.2",
  MllamaForConditionalGeneration: "0.10.2",
  XverseForCausalLM: "0.23.0",
  Dots1ForCausalLM: "0.23.0",
  BambaForCausalLM: "0.23.0",
  MiniMaxForCausalLM: "0.23.0",
  MiniMaxText01ForCausalLM: "0.23.0",
  MiniMaxM1ForCausalLM: "0.23.0",
  MiniMaxVL01ForConditionalGeneration: "0.23.0",
  BaiChuanForCausalLM: "0.23.0",
  BaichuanForCausalLM: "0.23.0",
  AquilaModel: "0.24.0",
  AquilaForCausalLM: "0.24.0",
  Grok1ModelForCausalLM: "0.24.0",
  Grok1ForCausalLM: "0.24.0",
  TarsierForConditionalGeneration: "0.24.0",
  Tarsier2ForConditionalGeneration: "0.23.0",
  MantisForConditionalGeneration: "0.24.0",
  AyaVisionForConditionalGeneration: "0.24.0",
  TeleChatForCausalLM: "0.25.0",
  PersimmonForCausalLM: "0.25.0",
  FuyuForCausalLM: "0.25.0",
  Plamo2ForCausalLM: "0.26.0",
  OuroForCausalLM: "0.26.0",
  ArcticForCausalLM: "0.28.0",
  ChameleonForConditionalGeneration: "0.28.0",
  MPTForCausalLM: "0.28.0",
  MptForCausalLM: "0.28.0",
  RWForCausalLM: "0.28.0",
  StableLMEpochForCausalLM: "0.28.0",
  OpenPanguVLForConditionalGeneration: "0.23.0",
  KeyeForConditionalGeneration: "0.33.0",
  KeyeVL1_5ForConditionalGeneration: "0.33.0",
  DbrxForCausalLM: "0.34.0",
  FalconMambaForCausalLM: "0.34.0",
  JambaForCausalLM: "0.34.0",
  JambaForSequenceClassification: "0.34.0",
  MambaForCausalLM: "0.34.0",
  TeleChat2ForCausalLM: "0.34.0",
  TeleChat3ForCausalLM: "0.34.0",
  TeleFLMForCausalLM: "0.34.0",
};

/** Why vLLM 0.36.0 will not load this config, or undefined when it will (as far as
 *  the config tells). `arch` is the class it would load; `until`, the last release
 *  that served it, when it was dropped; `linear`, when its model code cannot build
 *  the config's layers: Nemotron NAS blocks that replace attention or the MLP with
 *  a linear layer, which nemotron_nas.py has no module for. */
export function vllmRefuses(cfg: Json): { arch: string; until?: string; linear?: boolean } | undefined {
  const arch: unknown = Array.isArray(cfg?.architectures) ? cfg.architectures[0] : undefined;
  if (typeof arch !== "string") return undefined;
  if (VLLM_REMOVED[arch]) return { arch, until: VLLM_REMOVED[arch] };
  const c = cfg?.text_config ?? cfg;
  if (Array.isArray(c?.block_configs) && c.block_configs.some((b: Json) => b?.attention?.replace_with_linear || b?.ffn?.replace_with_linear)) {
    return { arch, linear: true };
  }
  return undefined;
}

/** Classes vLLM 0.36.0 builds with EncoderOnlyAttention whatever their config says
 *  (bert.py, roberta.py, bert_with_rope.py, modernbert.py, colbert.py, colmodernvbert.py,
 *  colultravbert.py, embedding_gemma2.py, lfm2.py, and through its Transformers backend
 *  GteModel and JinaEmbeddingsV3Model), and those its config step or class makes
 *  bidirectional (models/config.py, is_causal = False). ModernBertDecoder is causal. */
const ENCODER_CLASS =
  /^(Bert|Roberta|XLMRoberta|ModernBert(?!Decoder)|NomicBert|Gte(Model|New|ForSequence)|BgeM3|HF_ColBERT|ColBERT(ModernBert|JinaRoberta)|Col(Modern|Ultra)VBert|ModernVBert|UltraVBert|EmbeddingGemma2|JinaEmbeddingsV3|Lfm2Bidirectional|NemotronForDecision|LlamaBidirectional|LlamaNemotronVL|VoyageQwen3Bidirectional|OpenAIPrivacyFilter)/;

/** Whether vLLM 0.36.0 runs this config as an encoder, for which it allocates no KV
 *  cache (AttentionType.ENCODER_ONLY, skipped in v1/worker/gpu_model_runner.py).
 *  Read from the class and the switches vLLM reads, not from the model's purpose:
 *  Qwen3-Embedding embeds with a causal decoder and keeps its cache. */
export function encoderOnly(cfg: Json): boolean {
  const arch: unknown = Array.isArray(cfg?.architectures) ? cfg.architectures[0] : undefined;
  if (typeof arch !== "string") return false;
  if (ENCODER_CLASS.test(arch) || cfg.is_causal === false) return true;
  // Alibaba's gte-*-v1.5 name their class NewModel; vLLM serves it as GteNewModel.
  if (arch.startsWith("New") && cfg.model_type === "new") return true;
  if (arch === "Gemma3TextModel") return cfg.use_bidirectional_attention === true;
  return arch === "JinaEmbeddingsV5Model" && cfg.is_decoder === false;
}

/** Text-generation classes vLLM 0.36.0 sends to its Transformers backend
 *  (_TRANSFORMERS_SUPPORTED_MODELS in vllm/model_executor/models/registry.py), and the
 *  backend's own names. */
const TRANSFORMERS_CLASS = new Set([
  "AXK1", "Arcee", "Cwm", "Ernie4_5", "Exaone", "FlexOlmo", "Gemma", "Glm", "GPTBigCode", "GPTJ", "GPTNeoX",
  "HunYuanDenseV1", "HunYuanMoEV1", "InternLM3", "IQuestCoder", "Jais2", "Kolibri1", "Llama", "Mellum",
  "ModernBertDecoder", "Nanbeige", "Olmo", "Olmo2", "Olmo3", "Olmoe", "Param2MoE", "Phi", "Phi3", "Qwen2", "Qwen2Moe",
  "SarvamMLA", "SarvamMoE", "SeedOss", "SmolLM3", "StableLm", "Starcoder2", "VaultGemma", "Youtu", "Transformers", "TransformersMoE",
].map((x) => `${x}ForCausalLM`));

/** Whether vLLM 0.36.0 runs this config through Hugging Face Transformers. */
export function transformersBackend(cfg: Json): boolean {
  const arch: unknown = Array.isArray(cfg?.architectures) ? cfg.architectures[0] : undefined;
  return typeof arch === "string" && TRANSFORMERS_CLASS.has(arch);
}
