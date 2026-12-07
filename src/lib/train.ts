// Fine-tuning memory.
//
// Serving a model needs weights + KV cache. Training needs no KV cache at all,
// but it does need gradients, optimizer state and activations kept for the
// backward pass — which is why an 8B model you can serve on one 24 GB card
// needs well over 100 GB to fully fine-tune.
//
// Sources for the constants:
//  - 16 bytes/parameter for mixed-precision Adam: 2 (bf16 weights) + 2 (bf16
//    gradients) + 4 (fp32 master copy) + 4 (m) + 4 (v). This is the figure the
//    ZeRO paper and the HuggingFace training docs use.
//  - Activation memory per layer ~ 34 * s * b * h bytes, from Korthikanti et
//    al., "Reducing Activation Recomputation in Large Transformer Models"
//    (2022). The paper's extra 5*a*s^2*b term is the materialised attention
//    matrix, which flash-attention removes; modern fine-tuning uses it, so this
//    model assumes it and says so.
//  - Full gradient checkpointing keeps only each layer's input: 2 * s * b * h
//    bytes per layer, recomputing the rest.

import { BYTES_PER_GIB, resolveHeadDim, type ModelArch } from "./calc.ts";

export type TrainMode = "full" | "lora" | "qlora";
export const TRAIN_MODES: readonly TrainMode[] = ["full", "lora", "qlora"];

/** Which linear layers the adapter is attached to. */
export type LoraTarget = "attn" | "all";
export const LORA_TARGETS: readonly LoraTarget[] = ["attn", "all"];

/** Bytes per trainable parameter held by mixed-precision Adam: fp32 master + m + v. */
const ADAM_BYTES = 12;
/** Bytes per trainable parameter held as a bf16 gradient. */
const GRAD_BYTES = 2;
/** Bytes per resident parameter in the compute dtype (bf16). */
const COMPUTE_BYTES = 2;
/**
 * Bytes per resident parameter with a 4-bit NF4 base. QLoRA reports ~4.127 bits
 * per parameter once the quantization constants are themselves quantized
 * (double quantization), which is 0.516 bytes — not the naive 0.5.
 */
const NF4_BYTES = 0.516;
/** Activation bytes per token per layer per hidden unit, flash-attention assumed. */
const ACT_BYTES = 34;
/** With full recomputation only each layer's input is kept. */
const ACT_BYTES_CHECKPOINTED = 2;
/** Bytes per logit in standard PyTorch fp32 cross-entropy loss (batch × seq × vocab). */
const LOGIT_FP32_BYTES = 4;

export interface TrainInput {
  arch: ModelArch;
  mode: TrainMode;
  /** Sequences per optimizer step on this device. */
  batchSize: number;
  /** Tokens per sequence. */
  seqLength: number;
  gradientCheckpointing: boolean;
  /** LoRA rank (ignored for full fine-tuning). */
  loraRank: number;
  loraTarget: LoraTarget;
  /** Fixed CUDA context / fragmentation allowance, in GiB. */
  overheadGiB: number;
  /** When true (Liger / Unsloth / TRL chunked CE), skip materializing the full
   *  fp32 [batch, seq, vocab] logits tensor. Default false (standard PyTorch). */
  chunkedCrossEntropy?: boolean;
}

export interface TrainResult {
  /** Parameters that receive gradients. */
  trainableParams: number;
  /** Resident model weights in GiB (includes bf16 adapter weights for LoRA/QLoRA,
   *  and keeps embed_tokens / lm_head in bf16 under QLoRA as bitsandbytes does). */
  baseWeightsGiB: number;
  /** Share of baseWeightsGiB held by trainable bf16 LoRA adapter matrices (0 for full). */
  adapterWeightsGiB: number;
  gradientsGiB: number;
  optimizerGiB: number;
  /** Activation memory in GiB (includes fp32 cross-entropy logits unless chunked). */
  activationsGiB: number;
  /** Share of activationsGiB held by the fp32 [batch, seq, vocab] logits tensor. */
  logitsGiB: number;
  overheadGiB: number;
  totalGiB: number;
}

/**
 * Adapter parameter count. Each targeted projection of shape (d_in x d_out)
 * gains two low-rank factors, so it contributes r * (d_in + d_out).
 */
export function loraParams(arch: ModelArch, rank: number, target: LoraTarget): number {
  const h = arch.hiddenSize;
  const heads = arch.numAttentionHeads;
  const kvHeads = arch.numKeyValueHeads || heads;
  const headDim = resolveHeadDim(arch);
  const vHeadDim = arch.vHeadDim && arch.vHeadDim > 0 ? arch.vHeadDim : headDim;
  const qDim = heads * headDim;
  const kDim = kvHeads * headDim;
  const vDim = kvHeads * vHeadDim;
  const oDim = heads * vHeadDim;

  // q: h -> qDim, k: h -> kDim, v: h -> vDim, o: oDim -> h.
  // Models like Qwen3-32B, Qwen3-30B-A3B, Gemma 2/3 and gpt-oss have qDim != h.
  const attn = rank * ((h + qDim) + (h + kDim) + (h + vDim) + (oDim + h));
  const attnLayers = arch.attnLayers ?? arch.numLayers;
  if (target === "attn") return attnLayers * attn;

  // Gated MLP: two h x ffn projections up and one ffn x h down. On MoE models,
  // targeting every linear attaches adapters to each routed expert's MLP.
  const experts = arch.numExperts && arch.numExperts > 1 ? arch.numExperts : 1;
  const ffn = (experts > 1 ? arch.moeIntermediateSize : undefined) ?? arch.intermediateSize ?? Math.round(h * 3.5);
  const mlp = experts * rank * (h + ffn) * 3;
  return attnLayers * attn + arch.numLayers * mlp;
}

export function estimateTraining(i: TrainInput): TrainResult {
  const p = i.arch.numParams;
  const trainable = i.mode === "full" ? p : loraParams(i.arch, i.loraRank, i.loraTarget);

  // Under bitsandbytes QLoRA, embed_tokens and lm_head remain in bf16 rather than NF4.
  const head = i.arch.vocabSize && i.arch.hiddenSize ? i.arch.vocabSize * i.arch.hiddenSize : 0;
  const unquantized = Math.min(p, head * (i.arch.tieEmbeddings ? 1 : 2));
  const baseBytes =
    i.mode === "qlora"
      ? (p - unquantized) * NF4_BYTES + unquantized * COMPUTE_BYTES
      : p * COMPUTE_BYTES;
  // LoRA/QLoRA also store the trainable bf16 adapter matrices beside the frozen base.
  const adapterBytes = i.mode === "full" ? 0 : trainable * COMPUTE_BYTES;
  const gradBytes = trainable * GRAD_BYTES;
  const optBytes = trainable * ADAM_BYTES;

  // Activations are kept for the backward pass through the WHOLE network, so a
  // frozen base does not make them cheaper — the common surprise with LoRA.
  // Without chunked cross-entropy (Liger/Unsloth), PyTorch also materializes the
  // fp32 logits tensor of shape [batch, seq, vocab].
  const perUnit = i.gradientCheckpointing ? ACT_BYTES_CHECKPOINTED : ACT_BYTES;
  const layerActBytes = i.arch.numLayers * i.seqLength * i.batchSize * i.arch.hiddenSize * perUnit;
  const logitsBytes =
    !i.chunkedCrossEntropy && i.arch.vocabSize
      ? i.batchSize * i.seqLength * i.arch.vocabSize * LOGIT_FP32_BYTES
      : 0;

  const g = (b: number) => b / BYTES_PER_GIB;
  const baseWeightsGiB = g(baseBytes + adapterBytes);
  const adapterWeightsGiB = g(adapterBytes);
  const gradientsGiB = g(gradBytes);
  const optimizerGiB = g(optBytes);
  const logitsGiB = g(logitsBytes);
  const activationsGiB = g(layerActBytes + logitsBytes);

  return {
    trainableParams: trainable,
    baseWeightsGiB,
    adapterWeightsGiB,
    gradientsGiB,
    optimizerGiB,
    activationsGiB,
    logitsGiB,
    overheadGiB: i.overheadGiB,
    totalGiB: baseWeightsGiB + gradientsGiB + optimizerGiB + activationsGiB + i.overheadGiB,
  };
}

/**
 * Minimum GPUs to fit this training setup under ZeRO-3 / FSDP sharding.
 * Weights, gradients and optimizer state shard across ranks; each GPU still
 * holds its own per-device activations (for its local micro-batch) and CUDA
 * overhead. Returns null when activations + overhead alone exceed one card's
 * usable memory (needing a smaller micro-batch/sequence or tensor/sequence parallelism).
 */
export function trainingGpusNeeded(result: TrainResult, usableGiB: number): number | null {
  if (result.totalGiB <= usableGiB) return 1;
  const room = usableGiB - (result.activationsGiB + result.overheadGiB);
  if (room <= 0) return null;
  const shardable = result.baseWeightsGiB + result.gradientsGiB + result.optimizerGiB;
  return Math.max(1, Math.ceil(shardable / room));
}
