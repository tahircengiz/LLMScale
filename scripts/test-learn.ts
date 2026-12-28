// Verification tests for the interactive LLM Inference Lab (src/lib/learnLab.ts).
// Every formula, engine bridge, probability distribution and physical bound is
// pinned against closed-form identities and the validated calc/perf engine so no
// figure on the Learn page can drift or be fabricated.
// Run: node scripts/test-learn.ts

import { BYTES_PER_GIB, kvBytesPerToken, weightsBytes } from "../src/lib/calc.ts";
import {
  BIT_FORMATS,
  LAB_GPUS,
  LAB_MODELS,
  LAB_PRECISIONS,
  SAMPLE_LOGITS,
  attentionKindOf,
  causalPairs,
  compareAttentionVariants,
  drawFromDistribution,
  embeddingFootprint,
  evaluateSampling,
  fitBudgetReport,
  labGpu,
  labModel,
  parallelismReport,
  previewChunks,
  rooflineReport,
  stackBreakdown,
} from "../src/lib/learnLab.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

console.log("--- specimens ---");
check("4 specimen models span Dense+GQA, MoE+GQA, and MoE+MLA",
  LAB_MODELS.length === 4 &&
  LAB_MODELS.some((m) => !m.isMoE && attentionKindOf(m) === "gqa") &&
  LAB_MODELS.some((m) => m.isMoE && attentionKindOf(m) === "gqa") &&
  LAB_MODELS.some((m) => m.isMoE && attentionKindOf(m) === "mla"));
check("every specimen GPU has published bandwidth and dense tensor TFLOPS",
  LAB_GPUS.length === 4 && LAB_GPUS.every((g) => (g.bandwidthGBs ?? 0) > 0 && (g.tflops?.bf16 ?? 0) > 0));

console.log("\n--- 1. tokens & embeddings ---");
{
  const llama8 = labModel("llama-3.1-8b");
  const emb = embeddingFootprint(llama8, 1024);
  // Llama 3.1 8B: vocab=128256, hidden=4096, untied (input + lm_head = 2x).
  check("Llama 3.1 8B input embedding table = 128,256 × 4,096 = 525,336,576 params",
    emb.inputTableParams === 128256 * 4096, String(emb.inputTableParams));
  check("untied model doubles table params (input + lm_head)",
    !emb.tied && emb.totalTableParams === 2 * emb.inputTableParams);
  check("single token vector in BF16 = 4,096 × 2 = 8,192 bytes (8 KiB)",
    emb.tokenVectorBytes === 8192, String(emb.tokenVectorBytes));
  check("1,024 tokens × 8 KiB = 8 MiB sequence matrix",
    near(emb.sequenceMatrixMiB, 8, 1e-9), String(emb.sequenceMatrixMiB));

  // Vowel signs are combining marks (\p{M}), not letters: they belong to their word.
  check("Hindi and Bengali words stay whole",
    previewChunks("हिन्दी में लिखा").chunks.length === 3 && previewChunks("বাংলা ভাষায় লেখা").chunks.length === 3);

  const ch = previewChunks("The cat sat on the mat.");
  check("previewChunks computes exact UTF-8 byte count and non-empty pieces",
    ch.utf8Bytes === 23 && ch.chunks.length === 7 && ch.subwordPieces.length >= ch.chunks.length);
  const trCh = previewChunks("Çekoslovakyalılaştıramadıklarımızdan");
  check("agglutinative Turkish word splits into multiple UTF-8 bytes and subword pieces",
    trCh.utf8Bytes > trCh.text.length && trCh.subwordPieces.length > 4,
    `${trCh.utf8Bytes} bytes, ${trCh.subwordPieces.length} pieces`);
}

console.log("\n--- 2. causal attention & KV cache variants ---");
{
  check("causal pairs identity: n(n+1)/2",
    causalPairs(1) === 1 && causalPairs(6) === 21 && causalPairs(1024) === 524800);

  const llama8 = labModel("llama-3.1-8b");
  const rows = compareAttentionVariants(llama8, "fp16", 8192, 1);
  const mha = rows.find((r) => r.variant === "mha")!;
  const gqa = rows.find((r) => r.variant === "gqa")!;
  const mqa = rows.find((r) => r.variant === "mqa")!;
  const mla = rows.find((r) => r.variant === "mla")!;
  // Llama 3.1 8B has 32 Q heads and 8 KV heads → exact 4× GQA savings and 32× MQA savings.
  check("Llama 3.1 8B actual variant is GQA and matches kvBytesPerToken exactly",
    gqa.isActual && gqa.bytesPerToken === kvBytesPerToken(llama8, "fp16") && gqa.bytesPerToken === 131072,
    `${gqa.bytesPerToken} B/tok`);
  check("Llama 3.1 8B: MHA = 4× GQA, MQA = 1/32 MHA",
    near(gqa.savingVsMha, 4) && near(mqa.savingVsMha, 32) && near(mha.savingVsMha, 1));
  check("MLA shrinks KV cache further than GQA on Llama 3.1 8B",
    mla.bytesPerToken < gqa.bytesPerToken, `${mla.bytesPerToken} < ${gqa.bytesPerToken}`);

  const ds = labModel("deepseek-v3");
  const dsRows = compareAttentionVariants(ds, "fp16", 8192, 1);
  const dsMla = dsRows.find((r) => r.variant === "mla")!;
  // DeepSeek-V3: 61 layers × (512 + 64) × 2 bytes = 70,272 bytes/token.
  check("DeepSeek-V3 actual variant is MLA = 61 × 576 × 2 = 70,272 B/tok",
    dsMla.isActual && dsMla.bytesPerToken === 61 * (512 + 64) * 2 && dsMla.bytesPerToken === kvBytesPerToken(ds, "fp16"),
    `${dsMla.bytesPerToken} B/tok`);
  check("FP8 KV cache halves FP16 KV cache bytes per token",
    compareAttentionVariants(llama8, "fp8", 8192, 1).find((r) => r.isActual)!.bytesPerToken * 2 === gqa.bytesPerToken);
}

console.log("\n--- 3. transformer stack & MoE batch routing ---");
{
  const qwenMoe = labModel("qwen3-30b-a3b");
  const s1 = stackBreakdown(qwenMoe, "bf16", 1);
  const s32 = stackBreakdown(qwenMoe, "bf16", 32);
  // Qwen3-30B-A3B: E=128, k=8 → P(n=1) = 8/128 = 6.25%, P(n=32) = 1 - (120/128)^32 ≈ 87.33%.
  check("Qwen3-30B-A3B: param breakdown sums to exact total",
    near(s1.dist.embeddings + s1.dist.attention + s1.dist.ffn, qwenMoe.numParams, 1));
  check("Qwen3-30B-A3B: n=1 touches 8/128 (6.25%) of routed experts",
    near(s1.touchedExpertFraction, 8 / 128, 1e-9), `${(s1.touchedExpertFraction * 100).toFixed(2)}%`);
  check("Qwen3-30B-A3B: n=32 touches ~87.33% of routed experts",
    near(s32.touchedExpertFraction, 1 - Math.pow(1 - 8 / 128, 32), 1e-9) && s32.touchedExpertFraction > 0.87,
    `${(s32.touchedExpertFraction * 100).toFixed(2)}%`);
  check("MoE VRAM residency stays constant across batch sizes while bytes read grows",
    near(s1.residentGiB, s32.residentGiB) && s32.readPerStepGiB > s1.readPerStepGiB * 2,
    `resident=${s1.residentGiB.toFixed(1)} GiB, read(1)=${s1.readPerStepGiB.toFixed(1)}, read(32)=${s32.readPerStepGiB.toFixed(1)}`);

  const llama8 = labModel("llama-3.1-8b");
  const d1 = stackBreakdown(llama8, "bf16", 1);
  const d32 = stackBreakdown(llama8, "bf16", 32);
  check("Dense model touches 100% of weights at both batch=1 and batch=32",
    !d1.isMoE && d1.touchedExpertFraction === 1 && near(d1.readPerStepGiB, d32.readPerStepGiB));
}

console.log("\n--- 4. prefill vs decode (roofline) ---");
{
  const llama8 = labModel("llama-3.1-8b");
  const h100 = labGpu("h100-80");
  const spark = labGpu("nv-dgxspark-128");
  const r = rooflineReport(llama8, h100, "bf16", "fp16", 2048, 1);
  check("Llama 3.1 8B on H100: 2048-tok prefill is compute-bound, batch-1 decode is memory-bound",
    r.prefill.bound === "compute" && r.decodeAtBatch.bound === "memory",
    `prefill=${r.prefill.bound} (${(r.prefill.seconds * 1000).toFixed(1)} ms), decode=${r.decodeAtBatch.bound} (${r.decodeAtBatch.perUser.toFixed(1)} tok/s)`);
  check("prefill arithmetic intensity exceeds GPU ridge point while batch-1 decode sits far below it",
    r.prefillIntensity > r.ridgeFlopsPerByte && r.decodeIntensity < r.ridgeFlopsPerByte,
    `ridge=${r.ridgeFlopsPerByte.toFixed(0)}, prefill=${r.prefillIntensity.toFixed(0)}, decode=${r.decodeIntensity.toFixed(1)}`);
  check("total decode throughput grows with batch size",
    r.curve.length >= 6 && r.curve[r.curve.length - 1].total > r.curve[0].total * 10);

  // Unified memory vs HBM comparison: same model decodes faster on H100 (3350 GB/s) than DGX Spark (273 GB/s).
  const rSpark = rooflineReport(llama8, spark, "bf16", "fp16", 2048, 1);
  check("H100 (HBM3) decodes much faster than DGX Spark (unified LPDDR5X)",
    r.decodeAtBatch.perUser > rSpark.decodeAtBatch.perUser * 5,
    `H100=${r.decodeAtBatch.perUser.toFixed(1)} vs Spark=${rSpark.decodeAtBatch.perUser.toFixed(1)} tok/s`);

  // Every model × GPU × precision computes cleanly with finite positive numbers.
  let allFinite = true;
  for (const m of LAB_MODELS) {
    for (const g of LAB_GPUS) {
      for (const p of LAB_PRECISIONS) {
        const rep = rooflineReport(m, g, p, "fp16", 1024, 4);
        if (!Number.isFinite(rep.prefill.seconds) || rep.prefill.seconds <= 0 ||
            !Number.isFinite(rep.decodeAtBatch.perUser) || rep.decodeAtBatch.perUser <= 0 ||
            !Number.isFinite(rep.ridgeFlopsPerByte) || rep.ridgeFlopsPerByte <= 0) {
          allFinite = false;
        }
      }
    }
  }
  check("every specimen model × GPU × precision yields finite positive roofline figures", allFinite);
}

console.log("\n--- 5. logits, softmax, top-k, top-p & entropy ---");
{
  // Greedy (T=0) puts 100% probability on top-1 and 0 bits entropy.
  const greedy = evaluateSampling(SAMPLE_LOGITS, 0, 8, 1);
  check("T=0 (greedy) assigns 1.0 to top token and entropy = 0 bits, perplexity = 1",
    near(greedy.tokens[0].finalProb, 1) && near(greedy.entropyBits, 0) && near(greedy.perplexity, 1));

  // Softmax probabilities sum to 1.0 for every valid (T, topK, topP).
  for (const T of [0, 0.2, 0.7, 1.0, 1.8]) {
    for (const K of [1, 3, 5, 8]) {
      for (const P of [0.2, 0.5, 0.9, 1.0]) {
        const res = evaluateSampling(SAMPLE_LOGITS, T, K, P);
        const sum = res.tokens.reduce((s, x) => s + x.finalProb, 0);
        if (!near(sum, 1, 1e-9) || res.keptCount < 1 || res.keptCount > K) {
          check(`sampling sum=1 for T=${T}, K=${K}, P=${P}`, false, `sum=${sum}, kept=${res.keptCount}`);
        }
      }
    }
  }
  check("probabilities always sum to 1.0 across (T, top-k, top-p) sweep", true);

  // Higher temperature strictly increases Shannon entropy when unfiltered.
  const cool = evaluateSampling(SAMPLE_LOGITS, 0.4, 8, 1);
  const warm = evaluateSampling(SAMPLE_LOGITS, 1.0, 8, 1);
  const hot = evaluateSampling(SAMPLE_LOGITS, 2.0, 8, 1);
  check("higher temperature strictly increases Shannon entropy",
    cool.entropyBits < warm.entropyBits && warm.entropyBits < hot.entropyBits,
    `H(0.4)=${cool.entropyBits.toFixed(2)}, H(1.0)=${warm.entropyBits.toFixed(2)}, H(2.0)=${hot.entropyBits.toFixed(2)} bits`);

  // Top-k=3 keeps at most 3 tokens and zeroes the rest.
  const tk = evaluateSampling(SAMPLE_LOGITS, 1.0, 3, 1.0);
  check("top-k=3 keeps exactly 3 tokens and marks the rest droppedBy='topk'",
    tk.keptCount === 3 && tk.tokens.slice(3).every((x) => x.finalProb === 0 && x.droppedBy === "topk"));

  // Deterministic draw covers the support cleanly.
  check("drawFromDistribution returns top token at u=0 and a kept token at u=0.999",
    drawFromDistribution(tk.tokens, 0) === tk.tokens[0].token &&
    tk.tokens.slice(0, 3).some((x) => x.token === drawFromDistribution(tk.tokens, 0.999)));
}

console.log("\n--- 6. quantization & GPU fit ---");
{
  check("bit format layouts sum to exact effective bits",
    BIT_FORMATS.every((f) => near(f.signBits + f.expBits + f.mantissaBits + f.scaleOverheadBits, f.effectiveBits)));

  const llama70 = labModel("llama-3.3-70b");
  const h100 = labGpu("h100-80");
  const bf16 = fitBudgetReport(llama70, h100, "bf16", "fp16", 8192, 1);
  const int4 = fitBudgetReport(llama70, h100, "int4", "fp16", 8192, 1);
  check("Llama 3.3 70B on 1× H100: overflows in BF16, fits in INT4",
    !bf16.fits && int4.fits, `BF16=${bf16.calc.totalGiB.toFixed(1)} vs INT4=${int4.calc.totalGiB.toFixed(1)} / ${h100.vramGiB} GiB`);
  check("quantizing weights leaves KV cache completely unchanged",
    near(bf16.calc.kvCacheGiB, int4.calc.kvCacheGiB, 1e-9),
    `KV=${int4.calc.kvCacheGiB.toFixed(2)} GiB`);
  check("weightsGiB matches calc.weightsBytes exactly",
    near(int4.calc.weightsGiB, weightsBytes(llama70, "int4") / BYTES_PER_GIB, 1e-6));

  // Long context (128k) with 2 users on Llama 3.3 70B INT4: KV cache exceeds INT4 weights!
  const longCtx = fitBudgetReport(llama70, h100, "int4", "fp16", 131072, 2);
  check("at 128k × 2 users, Llama 3.3 70B FP16 KV cache exceeds its INT4 weights",
    longCtx.calc.kvCacheGiB > longCtx.calc.weightsGiB,
    `KV=${longCtx.calc.kvCacheGiB.toFixed(1)} GiB > INT4 weights=${longCtx.calc.weightsGiB.toFixed(1)} GiB`);
}

console.log("\n--- 7. multi-GPU parallelism (TP / PP / DP / EP) ---");
{
  const llama70 = labModel("llama-3.3-70b");
  const ds = labModel("deepseek-v3");
  const h100 = labGpu("h100-80");
  const rtx = labGpu("rtx4090-24");

  // 80 layers × 2 all-reduces/layer × 0.014 ms (NVLink) = 2.24 ms vs 0.055 ms (PCIe) = 8.80 ms.
  const nv = parallelismReport(llama70, h100, "bf16", "fp16", 8192, 4, 4);
  const pcie = parallelismReport(llama70, rtx, "bf16", "fp16", 8192, 4, 8);
  check("Llama 3.3 70B TP sync cost: NVLink 2.24 ms/step vs PCIe 8.80 ms/step",
    near(nv.tpSyncPerStepMs, 80 * 2 * 0.014, 1e-6) &&
    near(pcie.tpSyncPerStepMs, 80 * 2 * 0.055, 1e-6) &&
    nv.isFastLink && !pcie.isFastLink,
    `NVLink=${nv.tpSyncPerStepMs.toFixed(2)} ms vs PCIe=${pcie.tpSyncPerStepMs.toFixed(2)} ms`);
  check("Llama 3.3 70B BF16 fits on 4× H100 via TP 4 with valid vLLM flag",
    nv.best !== null && nv.best.fits && nv.best.flags.includes("--tensor-parallel-size"),
    nv.best ? `${nv.best.label} (${nv.best.perGpuGiB.toFixed(1)} GiB/GPU, ${nv.best.perUserTps.toFixed(1)} tok/s)` : "none");

  // DeepSeek-V3 on 8× B200 FP8 exposes Expert Parallelism (EP) layouts and marks MLA KV replicated.
  const b200 = labGpu("b200-192");
  const dsPar = parallelismReport(ds, b200, "fp8", "fp16", 8192, 8, 8);
  check("DeepSeek-V3 on 8× B200 FP8 includes EP layouts and flags MLA KV replication under TP>1",
    dsPar.layouts.some((l) => l.layout.ep && l.fits) &&
    dsPar.layouts.filter((l) => l.layout.tp > 1).every((l) => l.kvReplicated),
    dsPar.layouts.filter((l) => l.fits).map((l) => l.label).join(", "));
}

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
