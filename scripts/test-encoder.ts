// Encoder-only models keep no KV cache (2026-12-26). Run: node scripts/test-encoder.ts
//
// vLLM 0.31.0 allocates no KV blocks for attention built as EncoderOnlyAttention
// (AttentionType.ENCODER_ONLY, skipped in v1/worker/gpu_model_runner.py): BERT,
// RoBERTa, ModernBERT and the GTE / Nomic encoders, and decoders whose config makes
// them bidirectional. The sizing had given BAAI/bge-m3 24 GiB of cache at 8k tokens
// and 32 requests, beside 0.75 GiB of weights. A decoder that embeds, such as
// Qwen3-Embedding, does keep one.

import { calculate, contextShortfall, kvBytesPerSeq, kvBytesPerToken, kvBytesReadPerStepOnGpu, kvReservedPerSeq, layoutsOn, maxConcurrency, maxContextLength, typicalConcurrency, typicalOnLayout, weightsBytes, type ModelArch } from "../src/lib/calc.ts";
import { explainConfig } from "../src/lib/configExplain.ts";
import { formatGiB } from "../src/lib/format.ts";
import { archFromConfig, resolveModel } from "../src/lib/hf.ts";
import { DEFAULT_STATE, decodeState, encodeState } from "../src/lib/urlState.ts";
import { encoderOnly } from "../src/lib/vllmSupport.ts";
import { replayHub } from "./hub-replay.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- which configs vLLM runs as encoders ---");
const cls = (a: string, more = {}) => encoderOnly({ architectures: [a], ...more });
for (const a of ["BertModel", "BertForSequenceClassification", "XLMRobertaModel", "XLMRobertaForSequenceClassification", "RobertaForMaskedLM",
  "ModernBertModel", "ModernBertForMaskedLM", "NomicBertModel", "GteModel", "GteNewModel", "LlamaBidirectionalModel", "VoyageQwen3BidirectionalEmbedModel"])
  check(`${a}: encoder`, cls(a));
check("Alibaba's NewModel (model_type new): encoder", cls("NewModel", { model_type: "new" }));
check("a Qwen2 with is_causal false: encoder", cls("Qwen2Model", { is_causal: false }));
check("EmbeddingGemma (use_bidirectional_attention true): encoder", cls("Gemma3TextModel", { use_bidirectional_attention: true }));
check("Jina v5 nano (is_decoder false): encoder", cls("JinaEmbeddingsV5Model", { is_decoder: false }));
check("Jina v5 small: decoder", !cls("JinaEmbeddingsV5Model"));
check("Qwen3-Embedding (Qwen3ForCausalLM): decoder", !cls("Qwen3ForCausalLM"));
check("Gemma 4 (use_bidirectional_attention \"vision\"): decoder",
  !cls("Gemma4ForConditionalGeneration", { text_config: { use_bidirectional_attention: "vision" } }));
check("Llama: decoder", !cls("LlamaForCausalLM"));
check("no architectures: decoder", !encoderOnly({}) && !encoderOnly(undefined));

console.log("\n--- BAAI/bge-m3 ---");
const restore = replayHub(new URL("./fixtures/configs-regression/", import.meta.url));
let bge: ModelArch;
let cfg: unknown;
try {
  const r = await resolveModel("BAAI/bge-m3");
  bge = r.arch!;
  cfg = r.cfg;
} finally {
  restore();
}
check("read as an encoder", bge.encoderOnly === true);
check("no cache per token, per sequence, reserved or read",
  kvBytesPerToken(bge, "fp16") === 0 && kvBytesPerSeq(bge, "fp16", 8192) === 0 && kvReservedPerSeq(bge, "fp16", 8192) === 0 && kvBytesReadPerStepOnGpu(bge, "fp16", 8192, 2) === 0);
const int4 = weightsBytes(bge, "int4");
check("INT4 counts the vocabulary table once", int4 === ((bge.numParams - 250002 * 1024) * 4.25) / 8 + 250002 * 1024 * 2, `${(int4 / 1024 ** 3).toFixed(2)} GiB`);
const input = { arch: bge, weightDtype: "fp16" as const, kvDtype: "fp16" as const, contextLength: 8192, concurrency: 32 };
const r = calculate(input);
check("32 requests at 8k: under 5 GiB, not 26", r.kvCacheGiB === 0 && r.totalGiB < 5, `${r.totalGiB.toFixed(2)} GiB`);
check("no cache reads as 0, not as a trace of one", formatGiB(r.kvCacheGiB) === "0 GiB" && formatGiB(0.004) === "<0.01 GiB");
const seqs = r.batch.seqs;
check("max_num_seqs bounds the requests on 24 GiB", maxConcurrency(input, 22) === seqs, String(maxConcurrency(input, 22)));
check("…and 0 where the weights do not fit", maxConcurrency(input, 0.5) === 0 && maxContextLength(input, 0.5) === 0);
check("the context is the model's own", maxContextLength(input, 22) === bge.maxContext, String(maxContextLength(input, 22)));
check("nothing falls short", contextShortfall(input, 22) === null);
const load = { promptTokens: 512, outputTokens: 0, sharedPrefix: 100 };
const typ = typicalConcurrency(input, 22, load);
check("a typical load meets the same bound, and says so", typ.users === seqs && typ.capped);
const two = layoutsOn(input, 22, 2);
check("two GPUs as replicas serve twice as many", two.some((f) => f.layout.dp === 2 && f.maxUsers === 2 * seqs) && two.every((f) => f.fits && f.maxContext === bge.maxContext));
check("a replica of a layout too", typicalOnLayout(input, 22, load, { tp: 1, pp: 1, dp: 2, ep: false }) === seqs);
check("a link keeps it", decodeState(encodeState({ ...DEFAULT_STATE, hfId: "BAAI/bge-m3", arch: bge })).arch?.encoderOnly === true);
const e = explainConfig({ cfg, lang: "en", numParams: bge.numParams });
const kv = e.answers.find((a) => a.id === "kvcache");
check("the config decoder says it keeps none", kv?.parts.length === 1 && kv.parts[0].k === "kv.encoder", JSON.stringify(kv?.parts.map((p) => p.k)));
check("…in its portrait too", e.portrait.some((p) => p.k === "portrait.contextEncoder") && !e.portrait.some((p) => p.k === "portrait.context"));

console.log("\n--- a decoder is untouched ---");
const dec = archFromConfig({ architectures: ["Qwen3ForCausalLM"], num_hidden_layers: 28, hidden_size: 1024, num_attention_heads: 16, num_key_value_heads: 16, head_dim: 64, vocab_size: 151669 }, 595_776_512)!;
check("Qwen3-Embedding-0.6B keeps its cache", dec.encoderOnly === undefined && kvBytesPerToken(dec, "fp16") === 2 * 28 * 16 * 64 * 2, String(kvBytesPerToken(dec, "fp16")));
check("a degenerate decoder still holds nobody", maxConcurrency({ ...input, arch: { ...dec, attnLayers: 0 } }, 22) === 0);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
