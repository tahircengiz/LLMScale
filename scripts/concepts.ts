// The concept guides: how big the KV cache gets, how attention variants change it,
// and what quantization does and does not shrink, in every enabled language.
//
// Built by scripts/genPages.ts, which supplies the page shell and formatting. The
// prose is written by hand, a file per language in scripts/locales/; every number
// in it is computed from the engine and the bundled models when the page is built,
// so a worked example cannot fall out of step with the calculator it explains. A claim beyond LLMScale's own arithmetic
// names its source: the MQA, GQA and DeepSeek-V2 papers, gpt-oss's model card.

import {
  calculate,
  kvBytesPerToken,
  maxConcurrency,
  resolveHeadDim,
  usesMla,
  weightsBytes,
  BYTES_PER_GIB,
  type Dtype,
  type ModelArch,
} from "../src/lib/calc.ts";
import { KNOWN_MODELS, type KnownModel } from "../src/lib/models.ts";
import { batchFor, GPUS, stepDevice, usableGiB, type Gpu } from "../src/lib/gpus.ts";
import { BANDWIDTH_EFFICIENCY, computeTflops, decodeStep, prefillTime, weightBytesRead } from "../src/lib/perf.ts";
import { estimateTraining } from "../src/lib/train.ts";
import type { Lang } from "../src/lib/langs.ts";
import { PAGE_TEXT } from "./locales/index.ts";
import type { ConceptText } from "./locales/types.ts";
import { CONCEPT_FILES, GPUS_HUB, MODELS_HUB } from "../src/lib/staticPages.ts";

/** Formatting and links, bound to one language by genPages.ts. */
export interface Fmt {
  lang: Lang;
  gib(n: number): string;
  int(n: number): string;
  params(n: number): string;
  ratio(r: number): string;
  dec(s: string): string;
  href(file?: string): string;
  modelLink(id: string): string;
  gpuLink(id: string): string;
}

export interface Concept extends ConceptText {
  file: string;
}

const model = (id: string): KnownModel => {
  const m = KNOWN_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`concepts: no bundled model ${id}`);
  return m;
};
const card = (id: string): Gpu => {
  const g = GPUS.find((x) => x.id === id);
  if (!g) throw new Error(`concepts: no GPU ${id}`);
  return g;
};
const WORK = { kvDtype: "fp16" as Dtype };
const kvTok = (m: ModelArch) => kvBytesPerToken(m, "fp16");
const kvGiB = (m: ModelArch, ctx: number, users = 1) => (kvTok(m) * ctx * users) / BYTES_PER_GIB;
const wGiB = (m: ModelArch, d: Dtype) => weightsBytes(m, d) / BYTES_PER_GIB;
/** The same model with full multi-head attention: one key-value head per query head, no MLA. */
const asMha = (m: KnownModel): ModelArch => ({ ...m, numKeyValueHeads: m.numAttentionHeads, kvLoraRank: undefined, qkRopeHeadDim: undefined });
/** The same model as a calculator that ignores MLA would read it. */
const perHead = (m: KnownModel): ModelArch => ({ ...m, kvLoraRank: undefined, qkRopeHeadDim: undefined });
const kib = (f: Fmt, bytes: number) => `${f.dec((bytes / 1024).toFixed(1))} KiB`;
export const attentionType = (m: KnownModel) =>
  usesMla(m) ? "MLA" : m.numKeyValueHeads === 1 ? "MQA" : m.numKeyValueHeads < m.numAttentionHeads ? "GQA" : "MHA";
const link = (f: Fmt, file: string, text: string) => `<a href="${f.href(file)}">${text}</a>`;

// ── KV cache size ─────────────────────────────────────────────────────────────
function kvCache(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.kvCache;
  const ex = model("llama-3.1-8b");
  const peer = model("qwen2.5-7b");
  const L = ex.numLayers;
  const k = ex.numKeyValueHeads;
  const d = resolveHeadDim(ex);
  const exMax = ex.maxContext ?? 131072;
  const weights = wGiB(ex, "bf16");
  const kvMax = kvGiB(ex, exMax);
  const h100 = card("h100-80");
  const users = [8192, 32768, 131072].map((c) =>
    maxConcurrency({ arch: ex, weightDtype: "bf16", contextLength: c, ...WORK, batch: batchFor(h100) }, usableGiB(h100))
  );
  const CTX = [8192, 32768, 131072];
  const ids = ["llama-3.2-3b", "qwen2.5-7b", "llama-3.1-8b", "mistral-nemo-12b", "qwen3-32b", "llama-3.3-70b", "qwen2.5-72b", "deepseek-v3"];
  const rows = ids.map(model).map((m) => {
    const shape = usesMla(m) ? "MLA" : `${m.numKeyValueHeads} × ${resolveHeadDim(m)}`;
    const cells = CTX.map((c) => (c <= (m.maxContext ?? 0) ? `<td>${f.gib(kvGiB(m, c))}</td>` : "<td>—</td>")).join("");
    return `<tr><th scope="row">${f.modelLink(m.id)}</th><td>${m.numLayers}</td><td>${shape}</td><td>${kib(f, kvTok(m))}</td>${cells}</tr>`;
  }).join("");
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thModel}</th><th scope="col">${C.thLayers}</th><th scope="col">${C.thShape}</th><th scope="col">${C.thPerToken}</th><th scope="col">8k</th><th scope="col">32k</th><th scope="col">128k</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;

  const perTok = kvTok(ex);
  const peerTok = kvTok(peer);
  return {
    file: CONCEPT_FILES.kvCache,
    ...C.text({
      attention: link(f, CONCEPT_FILES.attention, C.attentionLink),
      quant: link(f, CONCEPT_FILES.quantization, C.quantLink),
      home: f.href(),
      quantHref: f.href(CONCEPT_FILES.quantization),
      modelsHref: f.href(MODELS_HUB),
      ex: ex.displayName,
      exLink: f.modelLink(ex.id),
      peer: peer.displayName,
      peerLink: f.modelLink(peer.id),
      layers: L,
      kvHeads: k,
      headDim: d,
      perTokBytes: f.int(perTok),
      perTok: kib(f, perTok),
      peerTok: kib(f, peerTok),
      kv8k: f.gib(kvGiB(ex, 8192)),
      exMax: f.int(exMax),
      kvMax: f.gib(kvMax),
      weights: f.gib(weights),
      kvOverWeights: kvMax > weights,
      peerParams: f.params(peer.numParams),
      exParams: f.params(ex.numParams),
      ratio: f.ratio(perTok / peerTok),
      table,
      h100: f.gpuLink(h100.id),
      h100Usable: f.gib(usableGiB(h100)),
      users: [f.int(users[0]), f.int(users[1]), f.int(users[2])],
    }),
  };
}

// ── GQA, MQA and MLA ──────────────────────────────────────────────────────────
function attention(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.attention;
  const mha = model("phi-3-mini");
  const gqa = model("llama-3.3-70b");
  const mla = model("deepseek-v3");
  const small = model("qwen2.5-7b");
  const big = model("llama-3.1-8b");
  const gqaCount = KNOWN_MODELS.filter((m) => attentionType(m) === "GQA").length;
  const kl = mla.kvLoraRank ?? 0;
  const qr = mla.qkRopeHeadDim ?? 0;
  const mlaVsHead = kvTok(perHead(mla)) / kvTok(mla);
  const pct = Math.round((Math.abs(big.numParams - small.numParams) / Math.max(big.numParams, small.numParams)) * 100);

  const ids = ["phi-3-mini", "llama-3.2-1b", "qwen2.5-7b", "llama-3.1-8b", "mistral-nemo-12b", "mixtral-8x7b", "qwen3-32b", "llama-3.3-70b", "qwen2.5-72b", "deepseek-v3"];
  const rows = ids.map(model).map((m) =>
    `<tr><th scope="row">${f.modelLink(m.id)}</th><td>${m.numAttentionHeads}</td><td>${usesMla(m) ? "—" : m.numKeyValueHeads}</td><td>${attentionType(m)}</td><td>${kib(f, kvTok(m))}</td><td>${f.ratio(kvTok(asMha(m)) / kvTok(m))}</td></tr>`
  ).join("");
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thModel}</th><th scope="col">${C.thQueryHeads}</th><th scope="col">${C.thKvHeads}</th><th scope="col">${C.thAttention}</th><th scope="col">${C.thPerToken}</th><th scope="col">${C.thVsMha}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;

  return {
    file: CONCEPT_FILES.attention,
    ...C.text({
      kv: link(f, CONCEPT_FILES.kvCache, C.kvLink),
      anatomyHref: f.href("anatomy.html"),
      kvHref: f.href(CONCEPT_FILES.kvCache),
      quantHref: f.href(CONCEPT_FILES.quantization),
      mha: f.modelLink(mha.id),
      mhaHeads: mha.numAttentionHeads,
      mhaLayers: mha.numLayers,
      mhaTok: kib(f, kvTok(mha)),
      gqa: f.modelLink(gqa.id),
      gqaName: gqa.displayName,
      gqaHeads: gqa.numAttentionHeads,
      gqaKvHeads: gqa.numKeyValueHeads,
      gqaTok: kib(f, kvTok(gqa)),
      gqaMhaTok: kib(f, kvTok(asMha(gqa))),
      gqaRatio: f.ratio(kvTok(asMha(gqa)) / kvTok(gqa)),
      gqaCount,
      bundled: KNOWN_MODELS.length,
      mla: f.modelLink(mla.id),
      mlaName: mla.displayName,
      mlaLayers: mla.numLayers,
      kvLoraRank: kl,
      ropeDim: qr,
      mlaTok: kib(f, kvTok(mla)),
      mlaRatio: f.ratio(mlaVsHead),
      mla8k: f.gib(kvGiB(mla, 8192)),
      perHead8k: f.gib(kvGiB(perHead(mla), 8192)),
      table,
      small: f.modelLink(small.id),
      big: f.modelLink(big.id),
      pct,
      sizeRatio: f.ratio(kvTok(big) / kvTok(small)),
      models: ids.length,
    }),
  };
}

// ── quantization ──────────────────────────────────────────────────────────────
function quantization(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.quantization;
  const cols = ["llama-3.1-8b", "qwen2.5-32b", "llama-3.3-70b", "llama-3.1-405b"].map(model);
  const precisions: [string, Dtype, number][] = [
    ["FP32", "fp32", 4],
    ["BF16 / FP16", "bf16", 2],
    ["FP8", "fp8", 1],
    ["INT8", "int8", 1],
    // 4.25 bits: a 4-bit weight plus its share of the group or block scales.
    ["INT4", "int4", 0.53],
  ];
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thPrecision}</th><th scope="col">${C.thBytes}</th>${cols.map((m) => `<th scope="col">${f.modelLink(m.id)}</th>`).join("")}</tr></thead>
<tbody>${precisions.map(([label, d, bytes]) => `<tr><th scope="row">${label}</th><td>${f.dec(String(bytes))}</td>${cols.map((m) => `<td>${f.gib(wGiB(m, d))}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>`;

  const oss = model("gpt-oss-120b");
  const h100 = card("h100-80");
  const ossNeed = calculate({ arch: oss, weightDtype: "int4", contextLength: 8192, concurrency: 1, ...WORK, batch: batchFor(h100) }).totalGiB;
  const long = model("llama-3.3-70b");
  const longKv = kvGiB(long, 131072);
  const longInt4 = wGiB(long, "int4");
  const moe = model("mixtral-8x7b");

  return {
    file: CONCEPT_FILES.quantization,
    ...C.text({
      kv: link(f, CONCEPT_FILES.kvCache, C.kvLink),
      home: f.href(),
      kvHref: f.href(CONCEPT_FILES.kvCache),
      attentionHref: f.href(CONCEPT_FILES.attention),
      gpusHref: f.href(GPUS_HUB),
      table,
      oss: f.modelLink(oss.id),
      ossNeed: f.gib(ossNeed),
      h100: f.gpuLink(h100.id),
      h100Usable: f.gib(usableGiB(h100)),
      long: f.modelLink(long.id),
      longBf16: f.gib(wGiB(long, "bf16")),
      longInt4: f.gib(longInt4),
      longKv: f.gib(longKv),
      kvOverInt4: longKv > longInt4,
      moe: f.modelLink(moe.id),
      moeParams: f.params(moe.numParams),
      moeBf16: f.gib(wGiB(moe, "bf16")),
      moeInt4: f.gib(wGiB(moe, "int4")),
      moeActive: f.params(moe.activeParams ?? 0),
    }),
  };
}

// ── prefill vs decode ─────────────────────────────────────────────────────────
function prefillDecode(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.prefillDecode;
  const ex = model("llama-3.1-8b");
  const h100 = card("h100-80");
  const spark = card("nv-dgxspark-128");
  const prompt = 2048;

  const hDev = stepDevice(h100);
  const sDev = stepDevice(spark);
  const hPf = prefillTime(ex, "bf16", prompt, { ...hDev, tflops: hDev.tflops! }, 1);
  const hDec1 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: prompt }, 1, hDev, 1)!;
  const hDec32 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: prompt }, 32, hDev, 1)!;
  const sDec1 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: prompt }, 1, sDev, 1)!;
  const hPeak = computeTflops(hDev.tflops!, "bf16");
  const hRidge = (hPeak * 1e12 * hDev.computeEfficiency) / (hDev.bandwidthGBs * 1e9 * BANDWIDTH_EFFICIENCY);

  const gpuIds = ["rtx4090-24", "l40s-48", "h100-80", "b200-192", "nv-dgxspark-128"];
  const rows = gpuIds.map(card).map((g) => {
    const d = stepDevice(g);
    const pf = prefillTime(ex, "bf16", prompt, { ...d, tflops: d.tflops! }, 1);
    const d1 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: prompt }, 1, d, 1)!;
    const d32 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: prompt }, 32, d, 1)!;
    const pfLabel = pf.seconds < 1 ? `${f.int(Math.round(pf.seconds * 1000))} ms` : `${f.dec(pf.seconds.toFixed(2))} s`;
    return `<tr><th scope="row">${f.gpuLink(g.id)}</th><td>${f.int(g.bandwidthGBs ?? 0)} GB/s</td><td>${f.dec(computeTflops(d.tflops!, "bf16").toFixed(0))}</td><td>${pfLabel}</td><td>${f.dec(d1.perUser.toFixed(1))} tok/s</td><td>${f.int(Math.round(d32.total))} tok/s</td></tr>`;
  }).join("");
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thGpu}</th><th scope="col">${C.thBw}</th><th scope="col">${C.thTflops}</th><th scope="col">${C.thPrefill}</th><th scope="col">${C.thDecode1}</th><th scope="col">${C.thDecode32}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;

  return {
    file: CONCEPT_FILES.prefillDecode,
    ...C.text({
      planHref: f.href("plan.html"),
      learnHref: f.href("learn.html"),
      kvHref: f.href(CONCEPT_FILES.kvCache),
      gpusHref: f.href(GPUS_HUB),
      ex: ex.displayName,
      exLink: f.modelLink(ex.id),
      h100: f.gpuLink(h100.id),
      spark: f.gpuLink(spark.id),
      h100Bw: `${f.int(h100.bandwidthGBs ?? 0)} GB/s`,
      sparkBw: `${f.int(spark.bandwidthGBs ?? 0)} GB/s`,
      h100Tflops: f.dec(hPeak.toFixed(0)),
      h100Ridge: f.int(Math.round(hRidge)),
      h100PrefillMs: `${f.int(Math.round(hPf.seconds * 1000))} ms`,
      h100Decode1: `${f.dec(hDec1.perUser.toFixed(1))} tok/s`,
      h100Decode32: `${f.int(Math.round(hDec32.total))} tok/s`,
      sparkDecode1: `${f.dec(sDec1.perUser.toFixed(1))} tok/s`,
      speedRatio: f.ratio(hDec1.perUser / sDec1.perUser),
      table,
    }),
  };
}

// ── mixture of experts (MoE) ──────────────────────────────────────────────────
function moe(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.moe;
  const ex = model("qwen3-30b-a3b");
  const dense = model("qwen3-32b");
  const h100 = card("h100-80");
  const hDev = stepDevice(h100);
  const E = ex.numExperts ?? 128;
  const k = ex.expertsPerToken ?? 8;
  const touched = (n: number) => `${f.dec(((1 - Math.pow(1 - k / E, n)) * 100).toFixed(1))}%`;
  const moeDec1 = decodeStep({ arch: ex, weightDtype: "bf16", kvDtype: "fp16", contextLength: 4096 }, 1, hDev, 1)!;
  const denseDec1 = decodeStep({ arch: dense, weightDtype: "bf16", kvDtype: "fp16", contextLength: 4096 }, 1, hDev, 1)!;

  const ids = ["mixtral-8x7b", "gpt-oss-20b", "qwen3-30b-a3b", "llama-4-scout", "gpt-oss-120b", "deepseek-v3"];
  const rows = ids.map(model).map((m) => {
    const mE = m.numExperts ?? 0;
    const mk = m.expertsPerToken ?? 0;
    const t32 = mE > 0 && mk > 0 ? `${f.dec(((1 - Math.pow(1 - mk / mE, 32)) * 100).toFixed(1))}%` : "—";
    return `<tr><th scope="row">${f.modelLink(m.id)}</th><td>${f.params(m.numParams)} / ${f.params(m.activeParams ?? m.numParams)}</td><td>${mk} / ${mE}</td><td>${f.gib(wGiB(m, "bf16"))}</td><td>${f.gib(wGiB(m, "int4"))}</td><td>${t32}</td></tr>`;
  }).join("");
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thModel}</th><th scope="col">${C.thParams}</th><th scope="col">${C.thExperts}</th><th scope="col">${C.thBf16}</th><th scope="col">${C.thInt4}</th><th scope="col">${C.thTouched32}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;

  return {
    file: CONCEPT_FILES.moe,
    ...C.text({
      anatomyHref: f.href("anatomy.html"),
      learnHref: f.href("learn.html"),
      quantHref: f.href(CONCEPT_FILES.quantization),
      modelsHref: f.href(MODELS_HUB),
      moe: ex.displayName,
      moeLink: f.modelLink(ex.id),
      dense: dense.displayName,
      denseLink: f.modelLink(dense.id),
      moeTotal: f.params(ex.numParams),
      moeActive: f.params(ex.activeParams ?? ex.numParams),
      moeExperts: E,
      moePerTok: k,
      moeBf16: f.gib(wGiB(ex, "bf16")),
      denseBf16: f.gib(wGiB(dense, "bf16")),
      h100: f.gpuLink(h100.id),
      moeRead1: f.gib(weightBytesRead(ex, "bf16", 1) / BYTES_PER_GIB),
      moeRead32: f.gib(weightBytesRead(ex, "bf16", 32) / BYTES_PER_GIB),
      moeTouched1: touched(1),
      moeTouched16: touched(16),
      moeTouched32: touched(32),
      moeTok1: `${f.dec(moeDec1.perUser.toFixed(1))} tok/s`,
      denseTok1: `${f.dec(denseDec1.perUser.toFixed(1))} tok/s`,
      table,
    }),
  };
}

// ── fine-tuning: full vs LoRA vs QLoRA ────────────────────────────────────────
function fineTuning(f: Fmt): Concept {
  const C = PAGE_TEXT[f.lang].concepts.fineTuning;
  const ex8 = model("llama-3.1-8b");
  const ex70 = model("llama-3.3-70b");
  const base = { batchSize: 1, seqLength: 2048, gradientCheckpointing: true, loraRank: 16, loraTarget: "all" as const, overheadGiB: 1.5 };
  const full8 = estimateTraining({ arch: ex8, mode: "full", ...base });
  const lora8 = estimateTraining({ arch: ex8, mode: "lora", ...base });
  const qlora8 = estimateTraining({ arch: ex8, mode: "qlora", ...base });
  const lora8NoCkpt = estimateTraining({ arch: ex8, mode: "lora", ...base, gradientCheckpointing: false });
  const full70 = estimateTraining({ arch: ex70, mode: "full", ...base });
  const qlora70 = estimateTraining({ arch: ex70, mode: "qlora", ...base });

  const ids = ["llama-3.2-3b", "llama-3.1-8b", "qwen3-32b", "llama-3.3-70b"];
  const rows = ids.map(model).map((m) => {
    const fu = estimateTraining({ arch: m, mode: "full", ...base });
    const lo = estimateTraining({ arch: m, mode: "lora", ...base });
    const ql = estimateTraining({ arch: m, mode: "qlora", ...base });
    const pct = `${f.dec(((lo.trainableParams / m.numParams) * 100).toFixed(2))}%`;
    return `<tr><th scope="row">${f.modelLink(m.id)}</th><td>${f.gib(fu.totalGiB)}</td><td>${f.gib(lo.totalGiB)}</td><td>${f.gib(ql.totalGiB)}</td><td>${pct}</td></tr>`;
  }).join("");
  const table = `<div class="scroll"><table>
<thead><tr><th scope="col">${C.thModel}</th><th scope="col">${C.thFull}</th><th scope="col">${C.thLora}</th><th scope="col">${C.thQlora}</th><th scope="col">${C.thTrainable}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;

  return {
    file: CONCEPT_FILES.fineTuning,
    ...C.text({
      trainHref: f.href("train.html"),
      learnHref: f.href("learn.html"),
      quantHref: f.href(CONCEPT_FILES.quantization),
      gpusHref: f.href(GPUS_HUB),
      ex8: ex8.displayName,
      ex8Link: f.modelLink(ex8.id),
      ex70: ex70.displayName,
      ex70Link: f.modelLink(ex70.id),
      full8: f.gib(full8.totalGiB),
      lora8: f.gib(lora8.totalGiB),
      qlora8: f.gib(qlora8.totalGiB),
      lora8Trainable: `${f.dec(((lora8.trainableParams / ex8.numParams) * 100).toFixed(2))}%`,
      full70: f.gib(full70.totalGiB),
      qlora70: f.gib(qlora70.totalGiB),
      actNoCkpt8: f.gib(lora8NoCkpt.activationsGiB),
      actCkpt8: f.gib(lora8.activationsGiB),
      logits8: f.gib(lora8.logitsGiB),
      table,
    }),
  };
}

export const CONCEPTS: ((f: Fmt) => Concept)[] = [kvCache, attention, quantization, prefillDecode, moe, fineTuning];
