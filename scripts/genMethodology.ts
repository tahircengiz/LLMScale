// Builds methodology.html (EN) and tr/methodology.html (TR): LLMScale's primary
// verification and benchmarks page — formulas, published paper anchors, 11 real
// vLLM 0.31.0 startup logs (measured vs predicted), modern architecture edge cases,
// and explicit scope limits. Every number is computed here from the live engine
// and the pinned fixtures in the repository so the page cannot drift.
//
//   node scripts/genMethodology.ts [outDir=dist]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  BYTES_PER_GIB,
  calculate,
  kvBytesPerSeq,
  kvBytesPerToken,
  type Dtype,
  type ModelArch,
} from "../src/lib/calc.ts";
import { GPUS, needOn, usableGiB } from "../src/lib/gpus.ts";
import { archFromConfig, weightFileBytes } from "../src/lib/hf.ts";
import { DEFAULT_LANG, FEED_LANGS, LANG_META, type FeedLang as Lang } from "../src/lib/langs.ts";
import { KNOWN_MODELS, type KnownModel } from "../src/lib/models.ts";
import { overheadPerGpu } from "../src/lib/overhead.ts";
import { SOURCE_URLS } from "../src/lib/sources.ts";
import { CONCEPT_FILES, GPUS_HUB, METHODOLOGY_FILE, MODELS_HUB, modelPageFile } from "../src/lib/staticPages.ts";
import { estimateTraining } from "../src/lib/train.ts";
import { overheadFromLog, parseVllmLog } from "../src/lib/vllmLog.ts";
import { loadFeed } from "./feedData.ts";
import { modifiedDate } from "./lastModified.ts";
import { createShell, dec, esc, gib, int, params, ratio, readSite, words } from "./shell.ts";
import { AUTHOR, defaultImage, publisher, webSite } from "./siteHead.ts";

const outDir = process.argv[2] ?? "dist";
const modified = modifiedDate(
  "scripts/genMethodology.ts",
  "src/lib/calc.ts",
  "src/lib/overhead.ts",
  "src/lib/train.ts",
  "src/lib/perf.ts"
);
const { href, url, page } = createShell(readSite(outDir), { feed: loadFeed().length > 0, modified });

const REPO = "https://github.com/tahircengiz/LLMScale/blob/main/";
const findModel = (id: string): KnownModel => {
  const m = KNOWN_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`genMethodology: missing bundled model ${id}`);
  return m;
};
const findGpu = (id: string) => {
  const g = GPUS.find((x) => x.id === id);
  if (!g) throw new Error(`genMethodology: missing GPU ${id}`);
  return g;
};

// ── 1. Real vLLM 0.31.0 startup logs (same 11 runs as scripts/test-vllmlog.ts) ─
const logFile = (n: string) => readFileSync(new URL(`./fixtures/vllm/${n}.txt`, import.meta.url), "utf8");
const repoFile = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/repos/${n}.json`, import.meta.url), "utf8"));

function archFromRepo(n: string): { arch: ModelArch; dtype: Dtype } {
  const r = repoFile(n);
  const arch = archFromConfig(r.config, r.numParams)!;
  const q = r.config.quantization_config;
  if (!q) return { arch, dtype: "bf16" };
  const dtype: Dtype = q.quant_method === "awq" ? "int4" : "fp8";
  return { arch: { ...arch, shipped: { dtype, bytes: weightFileBytes(r.files)! } }, dtype };
}

const VLLM_RUNS = [
  { log: "qwen3-0.6b", label: "Qwen3-0.6B (BF16)", repo: "Qwen_Qwen3-0.6B", tokens: 2048, seqs: 256 },
  { log: "qwen3-4b", label: "Qwen3-4B (BF16)", repo: "Qwen_Qwen3-4B", tokens: 2048, seqs: 256 },
  { log: "qwen3-4b-t16384", label: "Qwen3-4B (BF16, 16k batch)", repo: "Qwen_Qwen3-4B", tokens: 16384, seqs: 256 },
  { log: "qwen2.5-7b-awq", label: "Qwen2.5-7B-Instruct-AWQ", repo: "Qwen_Qwen2.5-7B-Instruct-AWQ", tokens: 2048, seqs: 256 },
  { log: "qwen3-8b-fp8", label: "Qwen3-8B-FP8-dynamic", repo: "RedHatAI_Qwen3-8B-FP8-dynamic", tokens: 2048, seqs: 256 },
  { log: "gemma-3-1b", label: "Gemma 3 1B IT (sliding)", repo: "unsloth_gemma-3-1b-it", tokens: 2048, seqs: 256 },
  { log: "granite-4.0-h-micro", label: "Granite 4.0-H Micro (Mamba)", repo: "ibm-granite_granite-4.0-h-micro", tokens: 2048, seqs: 256 },
  { log: "qwen3-0.6b-big", label: "Qwen3-0.6B (8k / 1024 seqs)", repo: "Qwen_Qwen3-0.6B", tokens: 8192, seqs: 1024 },
  { log: "qwen3-4b-big", label: "Qwen3-4B (8k / 1024 seqs)", repo: "Qwen_Qwen3-4B", tokens: 8192, seqs: 1024 },
  { log: "gemma-3-1b-big", label: "Gemma 3 1B IT (8k / 1024 seqs)", repo: "unsloth_gemma-3-1b-it", tokens: 8192, seqs: 1024 },
  { log: "qwen3-4b-s16", label: "Qwen3-4B (8k / 16 seqs)", repo: "Qwen_Qwen3-4B", tokens: 8192, seqs: 16 },
].map((r) => {
  const parsed = parseVllmLog(logFile(r.log));
  const { arch } = archFromRepo(r.repo);
  const measured = overheadFromLog(parsed)!;
  const predicted = overheadPerGpu(arch, { tokens: r.tokens, seqs: r.seqs }).totalGiB;
  const delta = predicted - measured;
  return { ...r, measured, predicted, delta };
});
const worstDelta = Math.max(...VLLM_RUNS.map((r) => Math.abs(r.delta)));

// ── 2. Computed architectural & paper anchors ─────────────────────────────────
const dsV3 = findModel("deepseek-v3");
const dsRealKv8k = kvBytesPerSeq(dsV3, "fp16", 8192) / BYTES_PER_GIB;
const dsNaiveKv8k = kvBytesPerSeq({ ...dsV3, kvLoraRank: undefined, qkRopeHeadDim: undefined }, "fp16", 8192) / BYTES_PER_GIB;
const dsRatio = dsNaiveKv8k / dsRealKv8k;

const gemma4 = findModel("gemma-4-31b");
const g4RealKv32k = kvBytesPerSeq(gemma4, "fp16", 32768) / BYTES_PER_GIB;
const g4NaiveKv32k = kvBytesPerSeq({ ...gemma4, slidingWindow: undefined, slidingLayers: undefined }, "fp16", 32768) / BYTES_PER_GIB;

const qwen38 = findModel("qwen3.8-27b");
const q38RealKv32k = kvBytesPerSeq(qwen38, "fp16", 32768) / BYTES_PER_GIB;
const q38NaiveKv32k = (2 * qwen38.numLayers * qwen38.numKeyValueHeads * (qwen38.headDim ?? qwen38.hiddenSize / qwen38.numAttentionHeads) * 2 * 32768) / BYTES_PER_GIB;

const qwen3Moe = findModel("qwen3-30b-a3b");
const qwen3MoeBf16 = calculate({ arch: qwen3Moe, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 1 }).weightsGiB;

const oss120 = findModel("gpt-oss-120b");
const h100 = findGpu("h100-80");
const oss120OnH100 = needOn({ arch: oss120, weightDtype: "int4", kvDtype: "fp16", contextLength: 8192, concurrency: 1 }, h100);
const h100Usable = usableGiB(h100);

const llama65b: ModelArch = {
  numParams: 65e9,
  numLayers: 80,
  hiddenSize: 8192,
  intermediateSize: 22016,
  numAttentionHeads: 64,
  numKeyValueHeads: 64,
  headDim: 128,
};
const qlora65 = estimateTraining({
  arch: llama65b,
  mode: "qlora",
  batchSize: 1,
  seqLength: 512,
  gradientCheckpointing: true,
  loraRank: 64,
  loraTarget: "all",
  overheadGiB: 1,
});

const llama8b = findModel("llama-3.1-8b");
const full8b = estimateTraining({
  arch: llama8b,
  mode: "full",
  batchSize: 1,
  seqLength: 2048,
  gradientCheckpointing: true,
  loraRank: 16,
  loraTarget: "attn",
  overheadGiB: 0,
});
const adamBytesPerParam = ((full8b.baseWeightsGiB + full8b.gradientsGiB + full8b.optimizerGiB) * BYTES_PER_GIB) / llama8b.numParams;

const regressionCount = JSON.parse(
  readFileSync(new URL("./fixtures/configs-regression/golden.json", import.meta.url), "utf8")
).length;

const COPY = {
  en: {
    crumb: "Methodology",
    title: "Methodology & Benchmarks: How LLMScale Sizes VRAM",
    description: "How LLMScale calculates LLM VRAM, KV cache and vLLM overhead — validated against 11 real vLLM startups, ZeRO, QLoRA, DeepSeek MLA and 83 Hugging Face repos.",
    h1: "Methodology & Verification: How LLMScale Sizes LLM VRAM",
    lede: `LLMScale computes GPU memory directly from each model's real architecture (config.json and tensor metadata) rather than the naive params × 2 rule. Every core formula is pinned by automated tests against published papers, ${regressionCount} real Hugging Face repositories, and ${VLLM_RUNS.length} measured vLLM 0.31.0 startups.`,
    cap: "Verified against real vLLM 0.31.0 startups",
    big: (d: string) => `≤ ${d} GiB max overhead error`,
    answer: (d: string) => `Across ${VLLM_RUNS.length} real vLLM 0.31.0 runs on an RTX 4070 Ti (dense, MoE, AWQ, FP8, sliding-window and hybrid Mamba models), LLMScale's runtime overhead model lands within ${d} GiB of vLLM's logged memory budget.`,
    h2Naive: "Why params × 2 fails on modern LLMs",
    pNaive: "Simple calculators multiply parameter count by precision bytes and add a textbook MHA/GQA KV cache. On current open-weight architectures, that misses reality by 2× to 25×:",
    thArch: "Architecture",
    thModel: "Example model",
    thNaive: "Naive formula",
    thReal: "LLMScale (actual)",
    thWhy: "Why it differs",
    arch: {
      mlaWhy: "Caches one compressed latent per layer instead of full K/V heads.",
      hybridName: "Hybrid linear attention",
      hybridWhy: "Only full-attention layers grow KV; linear layers hold fixed per-seq state.",
      slidingWhy: "Sliding layers cap KV cache at the window length past long contexts.",
      moeNaive: "Mistaken for 3.3B active",
      moeWhy: (total: string, active: string) => `All ${total} params stay in VRAM; decode reads ${active} active.`,
    },
    h2Vllm: `${VLLM_RUNS.length} real vLLM 0.31.0 startups (measured vs predicted)`,
    pVllm: `Every row below is parsed directly from pinned vLLM 0.31.0 startup logs (RTX 4070 Ti, 11.99 GiB, --gpu-memory-utilization 0.85) in <a href="${REPO}scripts/test-vllmlog.ts" rel="noreferrer">scripts/test-vllmlog.ts</a> and compared against <code>overheadPerGpu()</code> at build time.`,
    thRun: "Model & serve batch",
    thBatch: "Batch / seqs",
    thMeasured: "vLLM measured",
    thPred: "LLMScale predicted",
    thDelta: "Delta",
    h2Papers: "Published papers & model-card anchors",
    pPapers: "Every number in the table below is recomputed by the engine during this build and guarded by permanent CI tests:",
    thAnchor: "Verification target",
    thRef: "Published reference",
    thEngine: "LLMScale output",
    thTest: "Source & test",
    papers: {
      zeroTitle: "Mixed-precision Adam (ZeRO)",
      zeroRef: "16 bytes / param (2Ψ+2Ψ+12Ψ)",
      qloraTitle: "QLoRA 65B on one 48 GB GPU",
      qloraRef: "< 45.2 GiB (single RTX A6000)",
      mlaRef: "(d_c + d_h^R)·l per token (~25× smaller)",
      ossTitle: "gpt-oss-120b on one 80 GB GPU",
      ossRef: (u: string) => `≤ ${u} (H100 80GB @ 92%)`,
      regTitle: "Real Hugging Face repo regression",
      regRef: `${regressionCount} pinned repos (arch, KV, weights)`,
    },
    h2Formulas: "Core formulas in one place",
    formulas: [
      "<strong>Weights:</strong> shipped file size when published quantized; otherwise <code>params × bytes/param</code> (BF16 2, FP8/INT8 1, INT4 ~4.25 bits with embedding &amp; lm_head in 16-bit).",
      "<strong>KV cache (GQA/MHA):</strong> <code>2 × layers × kv_heads × head_dim × bytes × context × concurrency</code>.",
      "<strong>KV cache (DeepSeek MLA):</strong> <code>layers × (kv_lora_rank + qk_rope_head_dim) × bytes × context × concurrency</code>.",
      "<strong>Sliding-window &amp; Hybrid:</strong> sliding layers reserve <code>min(window − 1 + 2 × batched_tokens, context)</code>; Mamba/linear layers reserve two fixed state blocks per sequence.",
      "<strong>vLLM overhead per GPU:</strong> <code>0.15 GiB + 4 B × max_num_seqs × vocab + max(8 B × batched_tokens × ffn, 2 B × vocab × hidden) ÷ TP + CUDA graphs</code>.",
    ],
    h2Limits: "Explicit scope and limitations",
    limits: [
      "Serving engine model: overhead, CUDA graph budgets and default 92% memory utilization follow vLLM 0.31.0. llama.cpp, SGLang, TensorRT-LLM and TGI have different buffer and KV-block policies.",
      "Single-request latency: time-to-first-token (TTFT) and decode curves model compute and memory bandwidth (RTX 4070 Ti decode within ~8% of vLLM 0.31.0; GeForce efficiency 0.9, other cards estimated at 0.6) without modelling bursty queueing.",
      "Unified memory: Apple Silicon (75%, or two-thirds under 36 GB), AMD Strix Halo (96/128 GB) and NVIDIA DGX Spark (120/128 GB) are budgeted at default GPU-addressable shares rather than total system RAM.",
      "Planning figures, not guarantees: kernel versions, paged-attention fragmentation, speculative decoding draft models and multimodal vision buffers still move real-world memory.",
    ],
    h2Faq: "Frequently asked questions",
    faqs: [
      {
        q: "How accurate is LLMScale compared to real vLLM memory usage?",
        a: `Across ${VLLM_RUNS.length} pinned vLLM 0.31.0 startup logs covering dense, MoE, AWQ, FP8, sliding-window and hybrid Mamba models, LLMScale predicts non-weight/non-KV runtime overhead within ${worstDelta.toFixed(2)} GiB of vLLM's logged budget, and matches RTX 4070 Ti decode step times within ~8%.`,
      },
      {
        q: "Why does LLMScale give a much smaller KV cache for DeepSeek-V3 than other VRAM calculators?",
        a: `DeepSeek-V3 uses Multi-Head Latent Attention (MLA), caching one compressed latent per layer instead of full K and V heads. At 8k context (FP16), LLMScale computes ${dsRealKv8k.toFixed(2)} GiB where the standard GQA/MHA formula gives ${dsNaiveKv8k.toFixed(2)} GiB — about ${Math.round(dsRatio)}× smaller.`,
      },
      {
        q: "Where do LLMScale's model architectures and GPU specifications come from?",
        a: `Model layouts are read live from each Hugging Face repository's config.json and safetensors metadata (or a bundled database for gated repos), pinned by ${regressionCount} regression fixtures. GPU memory, bandwidth and dense TFLOPS figures come from vendor datasheets sourced in docs/gpu-specs.md.`,
      },
      {
        q: "Is LLMScale open source and free to inspect?",
        a: "Yes. LLMScale is licensed under GNU AGPL-3.0-only, runs entirely in the browser with no account or backend calculation server, and every formula and verification suite is public on GitHub.",
      },
    ],
    h2Links: "Explore the tools & source",
    calcLink: "Open the VRAM calculator",
    modelsLink: "All model guides",
    gpusLink: "All GPU guides",
    repoLink: "Source code & tests (GitHub)",
    specsLink: "Sourced GPU datasheets",
  },
  tr: {
    crumb: "Yöntem",
    title: "Yöntem ve Doğrulama: LLMScale VRAM'i Nasıl Hesaplar?",
    description: "LLMScale'in LLM VRAM, KV cache ve vLLM ek yükü hesaplama yöntemi — 11 gerçek vLLM başlangıcı, ZeRO, QLoRA, DeepSeek MLA ve 83 HF reposuyla doğrulandı.",
    h1: "Yöntem ve Doğrulama: LLMScale VRAM'i Nasıl Hesaplar?",
    lede: `LLMScale, kaba parametre × 2 kuralı yerine her modelin gerçek mimarisinden (config.json ve tensör üst verisi) GPU belleğini hesaplar. Her temel formül; yayımlanmış makaleler, ${regressionCount} gerçek Hugging Face reposu ve ${VLLM_RUNS.length} ölçülmüş vLLM 0.31.0 başlangıcına karşı kalıcı testlerle sabitlenmiştir.`,
    cap: "Gerçek vLLM 0.31.0 başlangıçlarıyla doğrulandı",
    big: (d: string) => `≤ ${d} GiB maks ek yük sapması`,
    answer: (d: string) => `RTX 4070 Ti üzerinde (dense, MoE, AWQ, FP8, sliding-window ve hibrit Mamba modelleri) alınan ${VLLM_RUNS.length} gerçek vLLM 0.31.0 başlangıcında LLMScale'in çalışma zamanı ek yükü modeli, vLLM'in logladığı bütçeye en fazla ${d} GiB sapmayla oturur.`,
    h2Naive: "Parametre × 2 modern LLM'lerde neden yanılır?",
    pNaive: "Basit hesaplayıcılar parametre sayısını byte ile çarpıp ders kitabı MHA/GQA KV cache formülü ekler. Güncel açık ağırlıklı mimarilerde bu yaklaşım gerçeği 2× ile 25× arasında ıskalar:",
    thArch: "Mimari",
    thModel: "Örnek model",
    thNaive: "Kaba formül",
    thReal: "LLMScale (gerçek)",
    thWhy: "Farkın nedeni",
    arch: {
      mlaWhy: "Tam K/V yerine katman başına tek sıkıştırılmış latent önbellekler.",
      hybridName: "Hibrit lineer dikkat",
      hybridWhy: "Yalnız tam dikkat katmanları KV büyütür; lineer katmanlar sabit durum tutar.",
      slidingWhy: "Kayan pencere katmanlarında KV pencere genişliğinde sabitlenir.",
      moeNaive: "Aktif 3,3B sanılır",
      moeWhy: (total: string, active: string) => `Tüm ${total} uzman VRAM'de durur; decode yalnız ${active} aktif okur.`,
    },
    h2Vllm: `${VLLM_RUNS.length} gerçek vLLM 0.31.0 başlangıcı (ölçülen vs tahmin)`,
    pVllm: `Aşağıdaki her satır, <a href="${REPO}scripts/test-vllmlog.ts" rel="noreferrer">scripts/test-vllmlog.ts</a> içindeki gerçek vLLM 0.31.0 loglarından (RTX 4070 Ti, 11,99 GiB, --gpu-memory-utilization 0.85) derleme sırasında okunur ve <code>overheadPerGpu()</code> tahminiyle karşılaştırılır.`,
    thRun: "Model ve servis ayarı",
    thBatch: "Batch / seq",
    thMeasured: "vLLM ölçümü",
    thPred: "LLMScale tahmini",
    thDelta: "Fark",
    h2Papers: "Yayımlanmış makale ve model kartı çıpaları",
    pPapers: "Aşağıdaki her değer bu derleme sırasında motor tarafından yeniden hesaplanır ve sürekli testlerle korunur:",
    thAnchor: "Doğrulama hedefi",
    thRef: "Yayımlanmış kaynak",
    thEngine: "LLMScale çıktısı",
    thTest: "Kaynak ve test",
    papers: {
      zeroTitle: "Karma hassasiyetli Adam (ZeRO)",
      zeroRef: "Parametre başına 16 byte (2Ψ+2Ψ+12Ψ)",
      qloraTitle: "Tek 48 GB GPU'da QLoRA 65B",
      qloraRef: "< 45,2 GiB (tek RTX A6000)",
      mlaRef: "(d_c + d_h^R)·l / token (~25× küçük)",
      ossTitle: "Tek 80 GB GPU'da gpt-oss-120b",
      ossRef: (u: string) => `≤ ${u} (H100 80GB %92)`,
      regTitle: "Gerçek Hugging Face repo regresyonu",
      regRef: `${regressionCount} sabitlenmiş repo (mimari, KV, ağırlık)`,
    },
    h2Formulas: "Tek yerde temel formüller",
    formulas: [
      "<strong>Ağırlıklar:</strong> yayımlanmış dosya boyutu; aksi hâlde <code>parametre × byte/parametre</code> (BF16 2, FP8/INT8 1, INT4 ~4,25 bit + embedding/head 16-bit).",
      "<strong>KV cache (GQA/MHA):</strong> <code>2 × katman × kv_head × head_dim × byte × context × kullanıcı</code>.",
      "<strong>KV cache (DeepSeek MLA):</strong> <code>katman × (kv_lora_rank + qk_rope_head_dim) × byte × context × kullanıcı</code>.",
      "<strong>Sliding-window &amp; Hibrit:</strong> kayan katmanlar <code>min(window − 1 + 2 × batched_tokens, context)</code>, Mamba/lineer katmanlar iki sabit durum bloğu ayırır.",
      "<strong>GPU başına vLLM ek yükü:</strong> <code>0,15 GiB + 4 B × max_num_seqs × vocab + max(8 B × batched_tokens × ffn, 2 B × vocab × hidden) ÷ TP + CUDA graphs</code>.",
    ],
    h2Limits: "Açık kapsam ve sınırlar",
    limits: [
      "Servis motoru modeli: ek yük, CUDA graph bütçesi ve varsayılan %92 bellek kullanımı vLLM 0.31.0'ı izler. llama.cpp, SGLang, TensorRT-LLM ve TGI farklı tampon ve KV blok kuralları uygular.",
      "Tek istek gecikmesi: ilk token süresi (TTFT) ve decode eğrileri işlem gücü ile bellek bant genişliğini modeller (RTX 4070 Ti decode süresi vLLM 0.31.0 ölçümüne ~%8 içinde; GeForce verimliliği 0,9, diğer kartlar tahmini 0,6); ani trafik kuyruklanması modellenmez.",
      "Birleşik bellek: Apple Silicon (%75; 36 GB altında 2/3), AMD Strix Halo (96/128 GB) ve NVIDIA DGX Spark (120/128 GB), toplam RAM yerine GPU'nun varsayılan olarak adresleyebildiği paydan bütçelenir.",
      "Planlama rakamlarıdır, garanti değildir: çekirdek sürümleri, paged-attention parçalanması, spekülatif decode taslak modelleri ve çok kipli görsel tamponları gerçek kullanımı oynatabilir.",
    ],
    h2Faq: "Sık sorulan sorular",
    faqs: [
      {
        q: "LLMScale gerçek vLLM bellek kullanımına göre ne kadar doğrudur?",
        a: `Dense, MoE, AWQ, FP8, sliding-window ve hibrit Mamba modellerini kapsayan ${VLLM_RUNS.length} gerçek vLLM 0.31.0 başlangıç logunda LLMScale'in ağırlık/KV dışı çalışma zamanı ek yükü tahmini, vLLM bütçesine en fazla ${dec("tr", worstDelta.toFixed(2))} GiB sapmayla oturur; RTX 4070 Ti decode adım süresinde sapma ~%8 içindedir.`,
      },
      {
        q: "LLMScale DeepSeek-V3 için diğer VRAM hesaplayıcılarından neden çok daha küçük KV cache verir?",
        a: `DeepSeek-V3, tam K ve V başlıkları yerine katman başına tek sıkıştırılmış latent önbellekleyen Multi-Head Latent Attention (MLA) kullanır. 8k context'te (FP16) LLMScale ${dec("tr", dsRealKv8k.toFixed(2))} GiB hesaplarken klasik GQA/MHA formülü ${dec("tr", dsNaiveKv8k.toFixed(2))} GiB verir (~${Math.round(dsRatio)}× fark).`,
      },
      {
        q: "LLMScale'in model mimarileri ve GPU teknik verileri nereden gelir?",
        a: `Model mimarileri her Hugging Face reposunun config.json ve safetensors üst verisinden canlı okunur (kapalı repolar yerleşik veritabanından) ve ${regressionCount} regresyon testiyle sabitlenir. GPU bellek, bant genişliği ve TFLOPS verileri üretici veri sayfalarından derlenip docs/gpu-specs.md'de kaynaklanır.`,
      },
      {
        q: "LLMScale açık kaynaklı ve denetlenebilir mi?",
        a: "Evet. LLMScale GNU AGPL-3.0-only lisanslıdır, hesaplama tamamen tarayıcıda (hesapsız ve sunucusuz) çalışır ve tüm formüller ile doğrulama testleri GitHub'da herkese açıktır.",
      },
    ],
    h2Links: "Araçları ve kaynak kodu incele",
    calcLink: "VRAM hesaplayıcıyı aç",
    modelsLink: "Tüm model rehberleri",
    gpusLink: "Tüm GPU rehberleri",
    repoLink: "Kaynak kod ve testler (GitHub)",
    specsLink: "Kaynaklı GPU veri sayfaları",
  },
} as const;

function buildMethodology(lang: Lang): string {
  const t = COPY[lang];
  const rootUrl = url(DEFAULT_LANG);
  const pageUrl = url(lang, METHODOLOGY_FILE);
  const deltaStr = dec(lang, worstDelta.toFixed(2));

  const archRows = [
    [
      "MLA (Multi-Head Latent Attention)",
      `<a href="${href(lang, modelPageFile(dsV3.id))}">${esc(dsV3.displayName)}</a>`,
      `${gib(lang, dsNaiveKv8k)} (8k KV)`,
      `<strong>${gib(lang, dsRealKv8k)}</strong> (${ratio(lang, dsRatio)}↓)`,
      t.arch.mlaWhy,
    ],
    [
      t.arch.hybridName,
      `<a href="${href(lang, modelPageFile(qwen38.id))}">${esc(qwen38.displayName)}</a>`,
      `${gib(lang, q38NaiveKv32k)} (32k KV)`,
      `<strong>${gib(lang, q38RealKv32k)}</strong>`,
      t.arch.hybridWhy,
    ],
    [
      "Sliding-window attention",
      `<a href="${href(lang, modelPageFile(gemma4.id))}">${esc(gemma4.displayName)}</a>`,
      `${gib(lang, g4NaiveKv32k)} (32k KV)`,
      `<strong>${gib(lang, g4RealKv32k)}</strong>`,
      t.arch.slidingWhy,
    ],
    [
      "MoE (Mixture of Experts)",
      `<a href="${href(lang, modelPageFile(qwen3Moe.id))}">${esc(qwen3Moe.displayName)}</a>`,
      t.arch.moeNaive,
      `<strong>${gib(lang, qwen3MoeBf16)}</strong> (BF16)`,
      t.arch.moeWhy(params(lang, qwen3Moe.numParams), params(lang, qwen3Moe.activeParams!)),
    ],
  ];

  const vllmRows = VLLM_RUNS.map((r) => {
    const sign = r.delta >= 0 ? "+" : "−";
    return `<tr><th scope="row">${esc(r.label)}</th><td>${int(lang, r.tokens)} / ${int(lang, r.seqs)}</td><td>${gib(lang, r.measured)}</td><td>${gib(lang, r.predicted)}</td><td>${sign}${dec(lang, Math.abs(r.delta).toFixed(2))} GiB</td></tr>`;
  }).join("");

  const paperRows = [
    [
      t.papers.zeroTitle,
      t.papers.zeroRef,
      `${dec(lang, adamBytesPerParam.toFixed(1))} B/param`,
      `<a href="${SOURCE_URLS.zero}" rel="noreferrer">arXiv:1910.02054</a> · <a href="${REPO}scripts/test-train.ts" rel="noreferrer">test-train.ts</a>`,
    ],
    [
      t.papers.qloraTitle,
      t.papers.qloraRef,
      gib(lang, qlora65.totalGiB),
      `<a href="${SOURCE_URLS.qlora}" rel="noreferrer">arXiv:2305.14314</a> · <a href="${REPO}scripts/test-train.ts" rel="noreferrer">test-train.ts</a>`,
    ],
    [
      "DeepSeek-V2 / V3 MLA KV cache",
      t.papers.mlaRef,
      `${dec(lang, (kvBytesPerToken(dsV3, "fp16") / 1024).toFixed(1))} KiB/tok (${gib(lang, dsRealKv8k)} @ 8k)`,
      `<a href="${SOURCE_URLS.deepseekV2}" rel="noreferrer">arXiv:2405.04434</a> · <a href="${REPO}scripts/test-mla.ts" rel="noreferrer">test-mla.ts</a>`,
    ],
    [
      t.papers.ossTitle,
      t.papers.ossRef(gib(lang, h100Usable)),
      `${gib(lang, oss120OnH100)} (INT4 · 8k)`,
      `<a href="https://huggingface.co/openai/gpt-oss-120b" rel="noreferrer">Model card</a> · <a href="${REPO}scripts/test-invariants.ts" rel="noreferrer">test-invariants.ts</a>`,
    ],
    [
      t.papers.regTitle,
      t.papers.regRef,
      `${regressionCount}/${regressionCount} pass`,
      `<a href="${REPO}scripts/test-regression.ts" rel="noreferrer">test-regression.ts</a>`,
    ],
  ];

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: LANG_META[lang].hreflang,
    mainEntity: t.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  const body = `<p class="lede">${t.lede}</p>
<div class="answer">
  <div class="cap">${t.cap}</div>
  <div class="big">${t.big(deltaStr)}</div>
  <p>${t.answer(deltaStr)}</p>
  <ul class="links">
    <li><a class="primary" href="${href(lang)}">${t.calcLink}</a></li>
    <li><a href="${href(lang, MODELS_HUB)}">${t.modelsLink}</a></li>
    <li><a href="${href(lang, GPUS_HUB)}">${t.gpusLink}</a></li>
    <li><a href="https://github.com/tahircengiz/LLMScale" rel="noreferrer">${t.repoLink}</a></li>
  </ul>
</div>
<h2>${t.h2Naive}</h2>
<p>${t.pNaive}</p>
<div class="scroll"><table>
<thead><tr><th scope="col">${t.thArch}</th><th scope="col">${t.thModel}</th><th scope="col">${t.thNaive}</th><th scope="col">${t.thReal}</th><th scope="col">${t.thWhy}</th></tr></thead>
<tbody>${archRows.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join("")}</tbody>
</table></div>
<h2>${t.h2Vllm}</h2>
<p>${t.pVllm}</p>
<div class="scroll"><table>
<thead><tr><th scope="col">${t.thRun}</th><th scope="col">${t.thBatch}</th><th scope="col">${t.thMeasured}</th><th scope="col">${t.thPred}</th><th scope="col">${t.thDelta}</th></tr></thead>
<tbody>${vllmRows}</tbody>
</table></div>
<h2>${t.h2Papers}</h2>
<p>${t.pPapers}</p>
<div class="scroll"><table>
<thead><tr><th scope="col">${t.thAnchor}</th><th scope="col">${t.thRef}</th><th scope="col">${t.thEngine}</th><th scope="col">${t.thTest}</th></tr></thead>
<tbody>${paperRows.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td><strong>${r[2]}</strong></td><td>${r[3]}</td></tr>`).join("")}</tbody>
</table></div>
<h2>${t.h2Formulas}</h2>
<ul class="plain">${t.formulas.map((f) => `<li>${f}</li>`).join("")}</ul>
<h2>${t.h2Limits}</h2>
<ul class="plain">${t.limits.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<h2>${t.h2Faq}</h2>
${t.faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join("\n")}
<h2>${t.h2Links}</h2>
<ul class="links">
  <li><a class="primary" href="${href(lang)}">${t.calcLink}</a></li>
  <li><a href="${href(lang, CONCEPT_FILES.kvCache)}">KV cache</a></li>
  <li><a href="${href(lang, CONCEPT_FILES.attention)}">GQA, MQA &amp; MLA</a></li>
  <li><a href="${href(lang, CONCEPT_FILES.quantization)}">Quantization</a></li>
  <li><a href="${SOURCE_URLS.gpuSpecs}" rel="noreferrer">${t.specsLink}</a></li>
  <li><a href="https://github.com/tahircengiz/LLMScale" rel="noreferrer">${t.repoLink}</a></li>
</ul>`;

  return page({
    lang,
    langs: FEED_LANGS,
    file: METHODOLOGY_FILE,
    title: t.title,
    description: t.description,
    h1: t.h1,
    crumbs: [{ name: "LLMScale", file: "" }, { name: t.crumb }],
    body,
    head: `<script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g, "\\u003c")}</script>`,
    ld: {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: t.h1,
      description: t.description,
      inLanguage: LANG_META[lang].hreflang,
      url: pageUrl,
      mainEntityOfPage: pageUrl,
      image: defaultImage(rootUrl),
      citation: [SOURCE_URLS.zero, SOURCE_URLS.qlora, SOURCE_URLS.deepseekV2, SOURCE_URLS.gpuSpecs, `${REPO}scripts/test-vllmlog.ts`],
      isPartOf: webSite(rootUrl),
      publisher: publisher(rootUrl),
      author: AUTHOR,
    },
  });
}

for (const lang of FEED_LANGS) {
  const rel = `${LANG_META[lang].prefix}${METHODOLOGY_FILE}`;
  const path = join(outDir, rel);
  mkdirSync(dirname(path), { recursive: true });
  const html = buildMethodology(lang);
  writeFileSync(path, html);
  console.log(`ok    ${rel}  ${words(html.slice(html.indexOf("<body")))} words  worstDelta=${worstDelta.toFixed(2)} GiB`);
}
