// Audit phase 4 (2026-12-07): permanent regressions for independent audit Phase 1 fixes.
// Run: node scripts/test-audit4.ts
//
// Covers:
//   - BUG-CALC-2: typicalConcurrency & typicalOnLayout when room < shared and unique === 0
//   - BUG-CALC-1: multi-GPU calculate().totalGiB === gpus * perGpuGiB & replicated kvCacheGiB
//   - BUG-PERF-1 / BUG-PERF-1B: kvBytesReadPerStepOnGpu, decodeStep & layoutStep EP KV scaling
//   - BUG-MODEL-1: bundled deepseek-v3 preset specParams, headDim=192, vHeadDim=128 & attnWidth

import { readFileSync } from "node:fs";
import {
  BYTES_PER_GIB,
  calculate,
  kvBytesPerSeq,
  kvBytesReadPerStep,
  kvBytesReadPerStepOnGpu,
  kvReservedPerSeq,
  kvSplit,
  maxConcurrency,
  resolveHeadDim,
  typicalConcurrency,
  typicalOnLayout,
  weightsBytes,
  type Dtype,
  type ModelArch,
} from "../src/lib/calc.ts";
import { batchFor, GPUS, stepDevice } from "../src/lib/gpus.ts";
import { archFromConfig } from "../src/lib/hf.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { specParamsOf } from "../src/lib/moe.ts";
import { BANDWIDTH_EFFICIENCY, decodeStep, KV_EFFICIENCY, layoutStep, prefillFlops, stepFloorMs, weightBytesRead } from "../src/lib/perf.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const known = (id: string) => KNOWN_MODELS.find((m) => m.id === id)! as ModelArch;
const gpu = (id: string) => GPUS.find((g) => g.id === id)!;
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

const v41Cfg = JSON.parse(readFileSync(new URL("./fixtures/configs/deepseek-ai_DeepSeek-V4.1-Flash.json", import.meta.url), "utf8"));
const v41 = archFromConfig(v41Cfg, 284e9)!;

console.log("--- BUG-CALC-2: sharedPrefix == inUse with insufficient KV room ---");
{
  const l70 = known("llama-3.3-70b");
  const h100 = gpu("h100-80");
  const batch = batchFor(h100);
  const base = { arch: l70, weightDtype: "fp8" as Dtype, kvDtype: "fp16" as Dtype, contextLength: 8192, batch, gpus: 1 };
  const c0 = calculate({ ...base, concurrency: 0 });
  const kv1GiB = kvReservedPerSeq(l70, "fp16", 8192, batch.tokens, 1) / BYTES_PER_GIB;
  const tightUsable = c0.perGpuGiB + 0.5; // 0.5 GiB < 2.5 GiB needed for 1 copy of prefix

  check("precondition: room (0.5 GiB) is strictly below one 8k sequence", kv1GiB > 2 && maxConcurrency(base, tightUsable) === 0, `kv1=${kv1GiB.toFixed(2)} GiB`);

  const cliffLoads = [
    { label: "prompt=8192, out=0, prefix=8192", promptTokens: 8192, outputTokens: 0, sharedPrefix: 8192 },
    { label: "prompt=8192, out=100, prefix=8192 (clamped to ctx)", promptTokens: 8192, outputTokens: 100, sharedPrefix: 8192 },
    { label: "prompt=12000, out=0, prefix=12000 (prompt > ctx)", promptTokens: 12000, outputTokens: 0, sharedPrefix: 12000 },
    { label: "prompt=4096, out=0, prefix=4096 (1.25 GiB > 0.5 GiB)", promptTokens: 4096, outputTokens: 0, sharedPrefix: 4096 },
  ];
  for (const load of cliffLoads) {
    const tc = typicalConcurrency(base, tightUsable, load);
    const tol1 = typicalOnLayout(base, tightUsable, load, { tp: 1, pp: 1, dp: 1, ep: false });
    check(`typicalConcurrency returns 0 when room < shared (${load.label})`, tc.users === 0 && !tc.capped, `users=${tc.users}`);
    check(`typicalOnLayout returns 0 when room < shared (${load.label})`, tol1 === 0, `users=${tol1}`);
  }

  // Multi-GPU PP/DP layout with room < shared
  const c0Tp2 = calculate({ ...base, gpus: 2, concurrency: 0 });
  const tightTp2 = c0Tp2.perGpuGiB + 0.2;
  const tolTp2 = typicalOnLayout(base, tightTp2, { promptTokens: 8192, outputTokens: 0, sharedPrefix: 8192 }, { tp: 2, pp: 1, dp: 1, ep: false });
  check("typicalOnLayout TP=2 returns 0 when room < shared", tolTp2 === 0, `users=${tolTp2}`);

  // Once room fits the shared prefix exactly (plus tiny epsilon), unique === 0 caps at batch.seqs
  const enoughUsable = c0.perGpuGiB + kv1GiB + 0.01;
  const tcFit = typicalConcurrency(base, enoughUsable, { promptTokens: 8192, outputTokens: 0, sharedPrefix: 8192 });
  const tolFit = typicalOnLayout(base, enoughUsable, { promptTokens: 8192, outputTokens: 0, sharedPrefix: 8192 }, { tp: 1, pp: 1, dp: 1, ep: false });
  check("typicalConcurrency returns batch.seqs once room >= shared (unique === 0)", tcFit.users === batch.seqs, `users=${tcFit.users} vs ${batch.seqs}`);
  check("typicalOnLayout returns batch.seqs once room >= shared (unique === 0)", tolFit === batch.seqs, `users=${tolFit} vs ${batch.seqs}`);

  // Also test DP=2 scaling once room fits one copy per replica
  const tolDp2 = typicalOnLayout(base, enoughUsable, { promptTokens: 8192, outputTokens: 0, sharedPrefix: 8192 }, { tp: 1, pp: 1, dp: 2, ep: false });
  check("typicalOnLayout DP=2 returns batch.seqs per replica once room >= shared", tolDp2 === batch.seqs, `users=${tolDp2}`);
}

console.log("\n--- BUG-CALC-1: strict multi-GPU conservation (totalGiB === gpus * perGpuGiB) ---");
{
  const h200 = gpu("h200-141");
  const batch = batchFor(h200);
  let violations = 0;
  let firstBad = "";

  for (const m of KNOWN_MODELS) {
    for (const gpus of [1, 2, 4, 8, 16]) {
      const r = calculate({ arch: m as ModelArch, weightDtype: "fp8", kvDtype: "bf16", contextLength: 32768, concurrency: 8, gpus, batch });
      const kvPerGpu = kvReservedPerSeq(m as ModelArch, "bf16", 32768, batch.tokens, gpus, batch.sparseMla) * 8;
      const expectedKvClusterGiB = (kvPerGpu * gpus) / BYTES_PER_GIB;
      const expectedTotalGiB = r.perGpuGiB * gpus;
      const sumPartsGiB = r.weightsGiB + r.kvCacheGiB + gpus * (r.activationsGiB + r.runtimeGiB);
      if (!near(r.totalGiB, expectedTotalGiB, 1e-12) || !near(r.kvCacheGiB, expectedKvClusterGiB, 1e-12) || !near(r.totalGiB, sumPartsGiB, 1e-12)) {
        violations++;
        firstBad ||= `${m.id} gpus=${gpus}: total=${r.totalGiB} vs ${expectedTotalGiB}, kv=${r.kvCacheGiB} vs ${expectedKvClusterGiB}`;
      }
    }
  }
  check(`all ${KNOWN_MODELS.length} bundled models × 5 GPU counts conserve totalGiB and kvCacheGiB`, violations === 0, firstBad);

  // Explicit DeepSeek-V3 MLA 8× H200 64K × 16 check (was missing 480.38 GiB)
  const dsv3 = known("deepseek-v3");
  const rV3 = calculate({ arch: dsv3, weightDtype: "fp8", kvDtype: "bf16", contextLength: 65536, concurrency: 16, gpus: 8, batch });
  const logicalKvGiB = rV3.kvPerSeqGiB * 16;
  check("DeepSeek-V3 TP=8 replicates MLA KV across all 8 GPUs", near(rV3.kvCacheGiB, logicalKvGiB * 8, 1e-12), `kvCache=${rV3.kvCacheGiB.toFixed(2)} GiB (8 × ${logicalKvGiB.toFixed(2)})`);
  check("DeepSeek-V3 TP=8 totalGiB === 8 * perGpuGiB", near(rV3.totalGiB, rV3.perGpuGiB * 8, 1e-12), `total=${rV3.totalGiB.toFixed(2)} GiB`);

  // Explicit GQA with TP > kvHeads (Qwen3-30B-A3B: 4 KV heads at TP=8 → 2× cluster KV)
  const q30 = known("qwen3-30b-a3b");
  const rQ30 = calculate({ arch: q30, weightDtype: "bf16", kvDtype: "bf16", contextLength: 32768, concurrency: 8, gpus: 8, batch });
  check("Qwen3-30B-A3B (4 KV heads) TP=8 doubles cluster KV vs logical", near(rQ30.kvCacheGiB, rQ30.kvPerSeqGiB * 8 * 2, 1e-12), `kvCache=${rQ30.kvCacheGiB.toFixed(2)} vs 2×${(rQ30.kvPerSeqGiB * 8).toFixed(2)}`);

  // Evenly sharded GQA (Llama 3.3 70B: 8 KV heads at TP=2/4/8 → 1× cluster KV, unchanged)
  const l70 = known("llama-3.3-70b");
  for (const tp of [1, 2, 4, 8]) {
    const rL = calculate({ arch: l70, weightDtype: "fp8", kvDtype: "bf16", contextLength: 32768, concurrency: 8, gpus: tp, batch });
    check(`Llama-3.3-70B (8 KV heads) TP=${tp} has no KV replication overhead`, near(rL.kvCacheGiB, rL.kvPerSeqGiB * 8, 1e-12));
  }

  // Compressed attention (DeepSeek-V4.1-Flash at TP=4 → 4× cluster KV)
  const rV41 = calculate({ arch: v41, weightDtype: "fp8", kvDtype: "fp8", contextLength: 262144, concurrency: 8, gpus: 4, batch });
  check("DeepSeek-V4.1-Flash TP=4 conserves totalGiB === 4 * perGpuGiB", near(rV41.totalGiB, rV41.perGpuGiB * 4, 1e-12) && near(rV41.kvCacheGiB, rV41.kvPerSeqGiB * 8 * 4, 1e-12));
}

console.log("\n--- BUG-PERF-1 & BUG-PERF-1B: per-GPU KV read scaling in decodeStep & layoutStep ---");
{
  const dsv3 = known("deepseek-v3");
  const q30 = known("qwen3-30b-a3b");
  const l70 = known("llama-3.3-70b");
  const h200 = gpu("h200-141");
  const h100 = gpu("h100-80");
  const devH200 = stepDevice(h200);
  const devH100 = stepDevice(h100);

  // MLA keeps 1× attention read regardless of TP
  const dsv3Read1 = kvBytesReadPerStep(dsv3, "bf16", 65536);
  check("MLA kvBytesReadPerStepOnGpu is invariant across TP=1/2/4/8",
    [1, 2, 4, 8].every((tp) => kvBytesReadPerStepOnGpu(dsv3, "bf16", 65536, tp) === dsv3Read1));

  // Compressed attention keeps 1× read regardless of TP (and never subtracts unadded state)
  const v41Read1 = kvBytesReadPerStep(v41, "fp8", 262144);
  check("V4.1 compressed kvBytesReadPerStepOnGpu is invariant across TP=1/2/4/8",
    [1, 2, 4, 8].every((tp) => kvBytesReadPerStepOnGpu(v41, "fp8", 262144, tp) === v41Read1));

  // Synthetic MLA + state hybrid: latent replicates (1×), recurrent state splits by TP
  const mlaHybrid: ModelArch = { ...dsv3, attnLayers: 30, stateLayers: 31, stateBytesPerSeq: 64 * 1024 * 1024 };
  const mhAttn = kvBytesReadPerStep(mlaHybrid, "bf16", 32768) - mlaHybrid.stateBytesPerSeq!;
  check("MLA hybrid keeps latent 1× and splits recurrent state by TP",
    near(kvBytesReadPerStepOnGpu(mlaHybrid, "bf16", 32768, 8), mhAttn + mlaHybrid.stateBytesPerSeq! / 8, 1e-12));

  // Synthetic DSA + state hybrid
  const dsaHybrid: ModelArch = {
    ...dsv3,
    sparseAttn: { topk: 2048, indexDim: 128, indexLayers: 61 },
    stateBytesPerSeq: 32 * 1024 * 1024,
  };
  const dsaAttn = kvBytesReadPerStep(dsaHybrid, "fp8", 65536) - dsaHybrid.stateBytesPerSeq!;
  check("DSA hybrid keeps sparse latent/index 1× and splits recurrent state by TP",
    near(kvBytesReadPerStepOnGpu(dsaHybrid, "fp8", 65536, 4), dsaAttn + dsaHybrid.stateBytesPerSeq! / 4, 1e-12));

  // Gemma 4 style dual-head (16 sliding KV heads, 4 global KV heads) at TP=8
  const gemma4Like: ModelArch = {
    numParams: 30e9, numLayers: 30, hiddenSize: 4096, intermediateSize: 16384,
    numAttentionHeads: 32, numKeyValueHeads: 16, headDim: 256,
    slidingWindow: 1024, slidingLayers: 25,
    globalAttn: { kvHeads: 4, headDim: 512 },
  };
  const g4SlidingPerGpu = (25 * 1024 * 2 * 16 * 256 * 2) / 8; // 16 heads across TP=8 → /8
  const g4FullPerGpu = (5 * 16384 * 2 * 4 * 512 * 2) / 4;     // 4 heads across TP=8 → /4 (2× replica)
  check("Gemma-4 dual-head splits sliding by min(tp,16) and global by min(tp,4)",
    near(kvBytesReadPerStepOnGpu(gemma4Like, "bf16", 16384, 8), g4SlidingPerGpu + g4FullPerGpu, 1e-12));

  // GQA with TP <= kvHeads (Llama 3.3 70B: 8 KV heads)
  const l70Read1 = kvBytesReadPerStep(l70, "bf16", 32768);
  check("Llama-3.3-70B (8 KV heads) divides KV read evenly by TP=2/4/8",
    [2, 4, 8].every((tp) => near(kvBytesReadPerStepOnGpu(l70, "bf16", 32768, tp), l70Read1 / tp, 1e-12)));

  // GQA with TP > kvHeads (Qwen3-30B-A3B: 4 KV heads)
  const q30Read1 = kvBytesReadPerStep(q30, "bf16", 32768);
  check("Qwen3-30B-A3B (4 KV heads) caps KV read split at 4 when TP=8 (2× of /8)",
    kvSplit(q30, 8) === 4 && near(kvBytesReadPerStepOnGpu(q30, "bf16", 32768, 8), q30Read1 / 4, 1e-12));

  // DeepSeek-V3 on 8× H200 (64K ctx, FP8 weights, BF16 KV, batch=32 total)
  const bpsH200 = h200.bandwidthGBs! * 1e9;
  const expectedKvMs = (kvBytesPerSeq(dsv3, "bf16", 65536) * 32) / (bpsH200 * KV_EFFICIENCY) * 1000;
  const expectedWeightMs = (weightBytesRead(dsv3, "fp8", 32) / 8) / (bpsH200 * BANDWIDTH_EFFICIENCY) * 1000;
  const expectedTp8Step = expectedWeightMs + expectedKvMs + stepFloorMs(dsv3, 8, devH200.layerMs);
  const tp8 = decodeStep({ arch: dsv3, weightDtype: "fp8", kvDtype: "bf16", contextLength: 65536 }, 32, devH200, 8)!;
  check("DeepSeek-V3 TP=8 KV read is ~40.94 ms (not 5.12 ms)", Math.abs(expectedKvMs - 40.94) < 0.05, `${expectedKvMs.toFixed(2)} ms`);
  check("DeepSeek-V3 TP=8 decodeStep matches replicated KV read formula", near(tp8.stepMs, expectedTp8Step, 1e-9) && tp8.stepMs > 55, `${tp8.stepMs.toFixed(2)} ms vs ${expectedTp8Step.toFixed(2)} ms`);

  // layoutStep ranking: DP=8·EP (4/rank) beats TP=2·DP=4·EP (8/rank) and TP=8 (32/rank)
  const baseV3 = { arch: dsv3, weightDtype: "fp8" as Dtype, kvDtype: "bf16" as Dtype, contextLength: 65536 };
  const lsTp8 = layoutStep(baseV3, 32, devH200, { tp: 8, pp: 1, dp: 1, ep: false })!;
  const lsTp2Dp4 = layoutStep(baseV3, 8, devH200, { tp: 2, pp: 1, dp: 4, ep: true })!;
  const lsDp8Ep = layoutStep(baseV3, 4, devH200, { tp: 1, pp: 1, dp: 8, ep: true })!;
  check("DeepSeek-V3 64K batch=32: DP=8·EP strictly beats TP=2·DP=4·EP and TP=8",
    lsDp8Ep.stepMs < lsTp2Dp4.stepMs && lsTp2Dp4.stepMs < lsTp8.stepMs,
    `DP8·EP=${lsDp8Ep.stepMs.toFixed(2)}ms < TP2·DP4·EP=${lsTp2Dp4.stepMs.toFixed(2)}ms < TP8=${lsTp8.stepMs.toFixed(2)}ms`);
  const totDp8Ep = lsDp8Ep.total * 8;
  const totTp8 = lsTp8.total * 1;
  check("DeepSeek-V3 DP=8·EP delivers >2× cluster throughput of TP=8 at 64K batch=32",
    totDp8Ep > totTp8 * 2,
    `${totDp8Ep.toFixed(0)} vs ${totTp8.toFixed(0)} tok/s`);

  // Qwen3-30B-A3B TP=8 decodeStep uses 1/4 KV share (not 1/8)
  const bpsH100 = h100.bandwidthGBs! * 1e9;
  const q30ExpKvMs = ((q30Read1 / 4) * 32) / (bpsH100 * KV_EFFICIENCY) * 1000;
  const q30Step = decodeStep({ arch: q30, weightDtype: "bf16", kvDtype: "bf16", contextLength: 32768 }, 32, devH100, 8)!;
  check("Qwen3-30B-A3B TP=8 decodeStep exceeds replicated 1/4 KV read floor",
    q30Step.stepMs > q30ExpKvMs + stepFloorMs(q30, 8, devH100.layerMs),
    `step=${q30Step.stepMs.toFixed(2)}ms > kvFloor=${q30ExpKvMs.toFixed(2)}ms`);
}

console.log("\n--- BUG-MODEL-1: bundled deepseek-v3 preset specParams, headDim, vHeadDim & attnWidth ---");
{
  const dsv3 = known("deepseek-v3");
  const expectedSpec = Math.round(specParamsOf(dsv3, { num_nextn_predict_layers: 1 }));
  check("deepseek-v3 specParams matches specParamsOf (1 MTP layer ~11.01B)",
    dsv3.specParams === expectedSpec && dsv3.specParams === 11010935934,
    `specParams=${dsv3.specParams} vs ${expectedSpec}`);

  const fp8WithSpec = weightsBytes(dsv3, "fp8") / BYTES_PER_GIB;
  const fp8WithoutSpec = weightsBytes({ ...dsv3, specParams: undefined }, "fp8") / BYTES_PER_GIB;
  const deltaGiB = fp8WithoutSpec - fp8WithSpec;
  check("unloaded MTP layer lowers deepseek-v3 FP8 weights by ~10.25 GiB",
    Math.abs(deltaGiB - 11010935934 / BYTES_PER_GIB) < 0.01,
    `${fp8WithoutSpec.toFixed(2)} → ${fp8WithSpec.toFixed(2)} GiB (-${deltaGiB.toFixed(2)} GiB)`);

  check("deepseek-v3 headDim is 192 (qk_nope 128 + qk_rope 64) and vHeadDim is 128",
    dsv3.headDim === 192 && dsv3.vHeadDim === 128 && resolveHeadDim(dsv3) === 192);

  // Extract quadratic attention term from prefillFlops: f(2T) - 2*f(T) + f(0) = 4 * L * d_eff * T^2
  const T = 4096;
  const f0 = prefillFlops(dsv3, 0);
  const fT = prefillFlops(dsv3, T);
  const f2T = prefillFlops(dsv3, 2 * T);
  const quad = f2T - 2 * fT + f0;
  const expectedEffWidth = 128 * ((192 + 128) / 2); // 20,480
  const expectedQuad = 4 * dsv3.numLayers * expectedEffWidth * T * T;
  check("prefillFlops uses asymmetric effective width heads*(192+128)/2 = 20,480",
    near(quad, expectedQuad, 1e-12),
    `got width ${(quad / (4 * dsv3.numLayers * T * T)).toFixed(1)} vs ${expectedEffWidth}`);

  // Symmetric model (no vHeadDim) unchanged
  const l70 = known("llama-3.3-70b");
  const qSym = prefillFlops(l70, 2 * T) - 2 * prefillFlops(l70, T) + prefillFlops(l70, 0);
  const expSym = 4 * l70.numLayers * (l70.numAttentionHeads * resolveHeadDim(l70)) * T * T;
  check("symmetric model prefillFlops is unchanged when vHeadDim is unset", near(qSym, expSym, 1e-12));
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
