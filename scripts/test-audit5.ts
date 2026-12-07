// Audit phase 5 (2026-12-07): permanent regressions for independent audit Phase 2 fixes.
// Run: node scripts/test-audit5.ts
//
// Covers:
//   - BUG-TRAIN-1: loraParams uses real qDim = heads*headDim & oDim = heads*vHeadDim
//   - BUG-TRAIN-2: loraParams(target="all") scales across numExperts & moeIntermediateSize
//   - BUG-TRAIN-3: QLoRA keeps embeddings/lm_head in bf16, includes adapter bf16 weights & fp32 logits
//   - BUG-TRAIN-4: trainingGpusNeeded shards only weights+grads+optimizer under ZeRO-3/FSDP
//   - BUG-PLAN-1: prefillFlops/prefillTime/planner include cached-prefix cross-attention & KV reads
//   - BUG-VLLM-1: priority="throughput" never drops below vllmBatch's defaults for the card
//   - BUG-LAYOUT-1: layoutsOn & layoutFor forbid expert parallelism when tp * dp > numExperts

import { readFileSync } from "node:fs";
import {
  BYTES_PER_GIB,
  kvBytesReadPerStepOnGpu,
  layoutFor,
  layoutsOn,
  resolveHeadDim,
  type ModelArch,
} from "../src/lib/calc.ts";
import { batchFor, computeEfficiency, GPUS, usableGiB } from "../src/lib/gpus.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { BANDWIDTH_EFFICIENCY, KV_EFFICIENCY, prefillFlops, prefillTime, REQUEST_MS, stepFloorMs, weightBytesRead } from "../src/lib/perf.ts";
import { planOptions } from "../src/lib/planner.ts";
import { estimateTraining, loraParams, trainingGpusNeeded } from "../src/lib/train.ts";
import { recommend } from "../src/lib/vllm.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const known = (id: string) => KNOWN_MODELS.find((m) => m.id === id)!;
const gpu = (id: string) => GPUS.find((g) => g.id === id)!;
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

console.log("--- BUG-TRAIN-1: loraParams q/o projection dims ---");
{
  const q32 = known("qwen3-32b"); // h=5120, heads=64, kvHeads=8, headDim=128 => qDim=8192
  const expectedQ32 = q32.numLayers * (16 * (5120 + 8192) * 2 + 16 * (5120 + 1024) * 2);
  check("Qwen3-32B attn LoRA r=16 matches h->8192 q/o shape (39.85M, not 33.55M)",
    loraParams(q32, 16, "attn") === expectedQ32,
    `${(loraParams(q32, 16, "attn") / 1e6).toFixed(2)}M vs ${(expectedQ32 / 1e6).toFixed(2)}M`);

  const q30 = known("qwen3-30b-a3b"); // h=2048, heads=32, kvHeads=4, headDim=128 => qDim=4096
  const expectedQ30 = q30.numLayers * (16 * (2048 + 4096) * 2 + 16 * (2048 + 512) * 2);
  check("Qwen3-30B-A3B attn LoRA r=16 matches h->4096 q/o shape",
    loraParams(q30, 16, "attn") === expectedQ30,
    `${(loraParams(q30, 16, "attn") / 1e6).toFixed(2)}M vs ${(expectedQ30 / 1e6).toFixed(2)}M`);

  // Asymmetric vHeadDim (o_proj is heads*vHeadDim -> h, v_proj is h -> kvHeads*vHeadDim)
  const asym: ModelArch = {
    numParams: 10e9, numLayers: 10, hiddenSize: 2048,
    numAttentionHeads: 16, numKeyValueHeads: 4, headDim: 192, vHeadDim: 128,
  };
  const expAsym = 10 * 8 * ((2048 + 3072) + (2048 + 768) + (2048 + 512) + (2048 + 2048));
  check("asymmetric K/V headDim uses headDim for q/k and vHeadDim for v/o",
    loraParams(asym, 8, "attn") === expAsym,
    `${loraParams(asym, 8, "attn")} vs ${expAsym}`);

  // Standard model where heads*headDim === hiddenSize stays unchanged
  const l8 = known("llama-3.1-8b");
  const expL8 = 32 * 16 * (2 * (4096 + 4096) + 2 * (4096 + 1024));
  check("Llama-3.1-8B (qDim === hiddenSize) is unchanged", loraParams(l8, 16, "attn") === expL8);
}

console.log("\n--- BUG-TRAIN-2: MoE loraParams target='all' ---");
{
  const mix = known("mixtral-8x7b"); // 8 experts, intermediateSize=14336 (moeIntermediateSize undefined)
  const expMix = mix.numLayers * (
    16 * (2 * (4096 + 4096) + 2 * (4096 + 1024)) +
    8 * 16 * 3 * (4096 + 14336)
  );
  const gotMix = loraParams(mix, 16, "all");
  check("Mixtral-8x7B target='all' r=16 counts all 8 experts (240.1M, not 41.9M)",
    gotMix === expMix,
    `${(gotMix / 1e6).toFixed(1)}M vs ${(expMix / 1e6).toFixed(1)}M`);

  const q30 = known("qwen3-30b-a3b"); // 128 experts, moeIntermediateSize=768
  const expQ30All = loraParams(q30, 16, "attn") + q30.numLayers * q30.numExperts! * 16 * 3 * (q30.hiddenSize + q30.moeIntermediateSize!);
  const gotQ30All = loraParams(q30, 16, "all");
  check("Qwen3-30B-A3B target='all' uses moeIntermediateSize across all 128 experts",
    gotQ30All === expQ30All && gotQ30All > loraParams(q30, 16, "attn") * 5,
    `${(gotQ30All / 1e6).toFixed(1)}M vs ${(expQ30All / 1e6).toFixed(1)}M`);
}

console.log("\n--- BUG-TRAIN-3: QLoRA 16-bit embed/lm_head, adapter weights & fp32 logits ---");
{
  const q7 = known("qwen2.5-7b"); // untied vocab=152064, h=3584
  const tr = estimateTraining({
    arch: q7, mode: "qlora", batchSize: 4, seqLength: 4096,
    gradientCheckpointing: true, loraRank: 16, loraTarget: "all", overheadGiB: 1,
  });
  const trChunked = estimateTraining({
    arch: q7, mode: "qlora", batchSize: 4, seqLength: 4096,
    gradientCheckpointing: true, loraRank: 16, loraTarget: "all", overheadGiB: 1,
    chunkedCrossEntropy: true,
  });

  const unquant = q7.vocabSize! * q7.hiddenSize * 2;
  const expectedBaseOnlyGiB = ((q7.numParams - unquant) * 0.516 + unquant * 2) / BYTES_PER_GIB;
  const expectedAdapterGiB = (tr.trainableParams * 2) / BYTES_PER_GIB;
  const expectedLogitsGiB = (4 * 4096 * q7.vocabSize! * 4) / BYTES_PER_GIB;

  check("QLoRA base keeps untied embed_tokens + lm_head in bf16 (+1.51 GiB on Qwen2.5-7B)",
    near(tr.baseWeightsGiB - tr.adapterWeightsGiB, expectedBaseOnlyGiB, 1e-9),
    `${(tr.baseWeightsGiB - tr.adapterWeightsGiB).toFixed(2)} vs ${expectedBaseOnlyGiB.toFixed(2)} GiB`);
  check("QLoRA includes bf16 trainable adapter weights in baseWeightsGiB",
    near(tr.adapterWeightsGiB, expectedAdapterGiB, 1e-9) && tr.adapterWeightsGiB > 0.05,
    `${tr.adapterWeightsGiB.toFixed(3)} GiB`);
  check("default PyTorch mode includes fp32 [b, s, vocab] cross-entropy logits (~9.28 GiB)",
    near(tr.logitsGiB, expectedLogitsGiB, 1e-9) && Math.abs(tr.logitsGiB - 9.28) < 0.05,
    `${tr.logitsGiB.toFixed(2)} GiB`);
  check("chunkedCrossEntropy=true drops the materialized logits tensor cleanly",
    trChunked.logitsGiB === 0 && near(tr.activationsGiB - trChunked.activationsGiB, expectedLogitsGiB, 1e-9));
  check("tied-embedding model quantizes only 1 vocab table in bf16 under QLoRA", (() => {
    const g3 = known("gemma-3-27b"); // tieEmbeddings=true
    const r = estimateTraining({ arch: g3, mode: "qlora", batchSize: 1, seqLength: 512, gradientCheckpointing: true, loraRank: 16, loraTarget: "attn", overheadGiB: 1 });
    const tied = g3.vocabSize! * g3.hiddenSize;
    const exp = ((g3.numParams - tied) * 0.516 + tied * 2 + r.trainableParams * 2) / BYTES_PER_GIB;
    return near(r.baseWeightsGiB, exp, 1e-9);
  })());
  check("5-part breakdown still sums strictly to totalGiB",
    near(tr.baseWeightsGiB + tr.gradientsGiB + tr.optimizerGiB + tr.activationsGiB + tr.overheadGiB, tr.totalGiB, 1e-12));
  check("full fine-tune keeps adapterWeightsGiB === 0 and exact 16 B/param static memory", (() => {
    const f = estimateTraining({ arch: q7, mode: "full", batchSize: 1, seqLength: 512, gradientCheckpointing: true, loraRank: 16, loraTarget: "all", overheadGiB: 1 });
    const bpp = ((f.baseWeightsGiB + f.gradientsGiB + f.optimizerGiB) * BYTES_PER_GIB) / q7.numParams;
    return f.adapterWeightsGiB === 0 && near(bpp, 16, 1e-12);
  })());
}

console.log("\n--- BUG-TRAIN-4: ZeRO-3 / FSDP multi-GPU training count ---");
{
  const l8 = known("llama-3.1-8b");
  const full = estimateTraining({
    arch: l8, mode: "full", batchSize: 2, seqLength: 4096,
    gradientCheckpointing: true, loraRank: 16, loraTarget: "attn", overheadGiB: 1,
  });
  const usable = 24 * 0.95; // 22.8 GiB
  const shardable = full.baseWeightsGiB + full.gradientsGiB + full.optimizerGiB;
  const fixed = full.activationsGiB + full.overheadGiB;
  const expected = Math.ceil(shardable / (usable - fixed));
  const naive = Math.ceil(full.totalGiB / usable);
  const got = trainingGpusNeeded(full, usable);
  check("trainingGpusNeeded accounts for per-GPU replicated activations + overhead",
    got === expected && got! > naive,
    `ZeRO-3=${got} vs naive ceil=${naive} (fixed=${fixed.toFixed(2)} GiB/GPU)`);

  // When activations + overhead alone exceed one card, ZeRO-3 alone cannot fit -> null
  const hugeAct = estimateTraining({
    arch: l8, mode: "lora", batchSize: 8, seqLength: 4096,
    gradientCheckpointing: false, loraRank: 16, loraTarget: "attn", overheadGiB: 1,
  });
  check("trainingGpusNeeded returns null when activations + overhead >= usableGiB",
    trainingGpusNeeded(hugeAct, usable) === null,
    `act+ov=${(hugeAct.activationsGiB + hugeAct.overheadGiB).toFixed(1)} GiB > ${usable.toFixed(1)} GiB`);

  const fitsOne = estimateTraining({
    arch: l8, mode: "qlora", batchSize: 1, seqLength: 512,
    gradientCheckpointing: true, loraRank: 16, loraTarget: "attn", overheadGiB: 1,
  });
  check("trainingGpusNeeded returns 1 when totalGiB <= usableGiB", trainingGpusNeeded(fitsOne, usable) === 1);

  const trainPage = readFileSync(new URL("../src/pages/TrainPage.tsx", import.meta.url), "utf8");
  check("TrainPage uses trainingGpusNeeded instead of naive Math.ceil(totalGiB / usable)",
    trainPage.includes("trainingGpusNeeded(") && !trainPage.includes("Math.ceil(result.totalGiB / usable)"));
}

console.log("\n--- BUG-PLAN-1: sharedPrefix cross-attention FLOPs & KV read ---");
{
  const l70 = known("llama-3.3-70b");
  const d = l70.numAttentionHeads * resolveHeadDim(l70); // 8192
  const newTok = 2000;
  const prefTok = 14000;
  const noPrefix = prefillFlops(l70, newTok);
  const withPrefix = prefillFlops(l70, newTok, prefTok);
  const expectedCross = 4 * d * l70.numLayers * newTok * prefTok;
  check("prefillFlops adds exact 4*d*L*new*prefix cross-attention (+73.4 TFLOPs on Llama-70B 14K+2K)",
    near(withPrefix - noPrefix, expectedCross, 1e-12),
    `+${((withPrefix - noPrefix) / 1e12).toFixed(2)} TFLOPs vs ${(expectedCross / 1e12).toFixed(2)} TFLOPs`);

  // Algebraic identity: causal(P + N) - causal(P) == prefillFlops(N, P) (minus one-time head)
  const fullPN = prefillFlops(l70, prefTok + newTok);
  const fullP = prefillFlops(l70, prefTok);
  const headFlops = 2 * l70.vocabSize! * l70.hiddenSize;
  check("algebraic identity: prefillFlops(P+N) - prefillFlops(P) === prefillFlops(N, P) - 2*head",
    near(fullPN - fullP, withPrefix - headFlops, 1e-12));

  // Sliding window identity: Gemma-3-27B (sliding layers cap cross-attention at window)
  const g3 = known("gemma-3-27b");
  const g3PN = prefillFlops(g3, 8192 + 1024);
  const g3P = prefillFlops(g3, 8192);
  const g3Inc = prefillFlops(g3, 1024, 8192);
  const g3Head = 2 * g3.vocabSize! * g3.hiddenSize;
  check("sliding-window identity holds for Gemma-3-27B with cached prefix",
    near(g3PN - g3P, g3Inc - g3Head, 1e-12));

  // Memory-bound single new token after huge cached prefix must include prefix KV read
  const h100 = gpu("h100-80");
  const dev = { tflops: h100.tflops!, bandwidthGBs: h100.bandwidthGBs!, computeEfficiency: computeEfficiency(h100) };
  const tPlain = prefillTime(l70, "fp8", 1, dev, 2);
  const tCached = prefillTime(l70, "fp8", 1, dev, 2, { tokens: 16384, kvDtype: "fp16" });
  const expKvSec = kvBytesReadPerStepOnGpu(l70, "fp16", 16384, 2) / (h100.bandwidthGBs! * 1e9 * KV_EFFICIENCY);
  const expWSec = (weightBytesRead(l70, "fp8", 1) / 2) / (h100.bandwidthGBs! * 1e9 * BANDWIDTH_EFFICIENCY);
  const fixedSec = (stepFloorMs(l70, 2) + REQUEST_MS) / 1000;
  check("prefillTime memory bound includes per-GPU cached prefix KV read",
    tCached.bound === "memory" && near(tCached.seconds, expWSec + expKvSec + fixedSec, 1e-9) && tCached.seconds > tPlain.seconds,
    `${(tPlain.seconds * 1000).toFixed(2)} → ${(tCached.seconds * 1000).toFixed(2)} ms (+${(expKvSec * 1000).toFixed(2)} ms KV)`);

  // Planner: 14K cached + 2K new must have strictly slower TTFT than 0 cached + 2K new,
  // yet still strictly faster than 0 cached + 16K new.
  const setup = { arch: l70, weightDtype: "fp8" as const, kvDtype: "fp16" as const, maxModelLen: 32768 };
  const p2k = planOptions(setup, { rps: 1, promptTokens: 2000, outputTokens: 1, sharedPrefix: 0, ttftS: 5, tpotMs: 100 }, h100).options.find((o) => o.tp === 2 && o.pp === 1)!;
  const p14_2 = planOptions(setup, { rps: 1, promptTokens: 16000, outputTokens: 1, sharedPrefix: 14000, ttftS: 5, tpotMs: 100 }, h100).options.find((o) => o.tp === 2 && o.pp === 1)!;
  const p16k = planOptions(setup, { rps: 1, promptTokens: 16000, outputTokens: 1, sharedPrefix: 0, ttftS: 5, tpotMs: 100 }, h100).options.find((o) => o.tp === 2 && o.pp === 1)!;
  check("planner TTFT orders 2K fresh < 14K cached + 2K fresh < 16K fresh",
    p2k.ttftS < p14_2.ttftS && p14_2.ttftS < p16k.ttftS,
    `${(p2k.ttftS * 1000).toFixed(1)} < ${(p14_2.ttftS * 1000).toFixed(1)} < ${(p16k.ttftS * 1000).toFixed(1)} ms`);
}

console.log("\n--- BUG-VLLM-1: throughput priority never undercuts card vllmBatch defaults ---");
{
  const b200 = gpu("b200-192");
  const mi300 = gpu("mi300x-192");
  const l8 = known("llama-3.1-8b");
  const q72 = known("qwen2.5-72b");

  for (const g of [b200, mi300]) {
    const def = batchFor(g);
    const rec = recommend({
      hfId: q72.hfId, arch: q72, priority: "throughput", task: "chat",
      gpuVramGiB: g.visibleGiB ?? g.vramGiB, gpuName: g.name, gpuCount: 1, maxModelLen: 8192, weightDtype: "fp8",
    });
    const batched = Number(rec.flags.find((f) => f.flag === "--max-num-batched-tokens")?.value ?? 0);
    check(`${g.name}: throughput keeps --max-num-batched-tokens >= ${def.tokens}`,
      batched === def.tokens && batched === 16384,
      `got ${batched}`);

    // With ample KV room (8B at 1K ctx on 8×192 GB), --max-num-seqs reaches full 1024 default
    const roomy = recommend({
      hfId: l8.hfId, arch: l8, priority: "throughput", task: "chat",
      gpuVramGiB: g.visibleGiB ?? g.vramGiB, gpuName: g.name, gpuCount: 8, maxModelLen: 1024, weightDtype: "fp8",
    });
    const seqs = Number(roomy.flags.find((f) => f.flag === "--max-num-seqs")?.value ?? 0);
    check(`${g.name}: throughput keeps --max-num-seqs === ${def.seqs} when memory allows`,
      seqs === def.seqs && seqs === 1024,
      `got ${seqs}`);
  }

  // Small card (RTX 4090: default 2048/256) still gets raised to 8192 tokens
  const rtx = gpu("rtx4090-24");
  const small = recommend({
    hfId: l8.hfId, arch: l8, priority: "throughput", task: "chat",
    gpuVramGiB: rtx.visibleGiB ?? rtx.vramGiB, gpuName: rtx.name, gpuCount: 1, maxModelLen: 4096, weightDtype: "int4",
  });
  check("small card (RTX 4090) still raises --max-num-batched-tokens to 8192",
    small.flags.find((f) => f.flag === "--max-num-batched-tokens")?.value === "8192");
}

console.log("\n--- BUG-LAYOUT-1: EP forbids tp * dp > numExperts ---");
{
  const mix = known("mixtral-8x7b"); // 8 experts
  const l40s = gpu("l40s-48");
  const usable = usableGiB(l40s);
  const batch = batchFor(l40s);

  for (const n of [8, 12, 16, 24, 32]) {
    const list = layoutsOn({ arch: mix, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 32, batch }, usable, n);
    const bad = list.filter((f) => f.layout.ep && f.layout.tp * f.layout.dp > mix.numExperts!);
    check(`Mixtral-8x7B on ${n}× L40S produces zero EP layouts with tp*dp > 8`,
      bad.length === 0,
      bad.length ? JSON.stringify(bad[0].layout) : `${list.filter((f) => f.layout.ep).length} valid EP layouts`);
  }

  // On 8× L40S, valid EP layouts (tp*dp === 8) are still generated
  const at8 = layoutsOn({ arch: mix, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 32, batch }, usable, 8);
  check("Mixtral-8x7B on 8× L40S still includes valid EP layouts (tp*dp <= 8)",
    at8.some((f) => f.layout.ep && f.layout.tp * f.layout.dp === 8));

  // layoutFor on high concurrency also never returns tp*dp > numExperts
  for (const users of [1, 8, 32, 128, 256]) {
    const l = layoutFor({ arch: mix, weightDtype: "bf16", kvDtype: "fp16", contextLength: 16384, concurrency: users, batch }, usable, 128);
    check(`layoutFor Mixtral-8x7B u=${users} respects EP <= 8`,
      !l || !l.ep || l.tp * l.dp <= mix.numExperts!,
      l ? `tp=${l.tp} pp=${l.pp} dp=${l.dp} ep=${l.ep}` : "null");
  }
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
