// Phase 3 calculation-audit regression suite:
//   - BUG-PERF-2: IEEE FP32 TFLOPS (datasheet + bf16/4 fallback) & native FP4 tensor throughput
//   - LIMIT-PERF-3: interconnect-aware all-reduce latency (NVLink/IF, narrow bridge, PCIe-only)
//   - LIMIT-PLAN-2: continuous-batching / chunked-prefill decode contention in planner TTFT
//   - LIMIT-PP-1: unsharded embed_tokens (stage 0) & lm_head (last stage) under PP > 1
//   - Live hf.ts MLA headDim / vHeadDim alignment (DeepSeek-V3, GLM-5, GLM-5.3-Flash, Kimi-Linear, V4.1)
//
// Run: node scripts/test-audit6.ts
import { readFileSync } from "node:fs";
import {
  BYTES_PER_GIB,
  calculate,
  kvBytesPerToken,
  kvReservedPerSeq,
  layoutsOn,
  resolveHeadDim,
  weightsBytes,
  type ModelArch,
} from "../src/lib/calc.ts";
import { allReduceMsOf, batchFor, computeEfficiency, GPUS, stepDevice, usableGiB } from "../src/lib/gpus.ts";
import { archFromConfig } from "../src/lib/hf.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { overheadPerGpu } from "../src/lib/overhead.ts";
import {
  ALLREDUCE_MS,
  BRIDGE_ALLREDUCE_MS,
  computeTflops,
  decodeStep,
  PCIE_ALLREDUCE_MS,
  prefillTime,
  stepFloorMs,
} from "../src/lib/perf.ts";
import { planOptions } from "../src/lib/planner.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const model = (id: string) => KNOWN_MODELS.find((m) => m.id === id)!;
const gpu = (id: string) => GPUS.find((g) => g.id === id)!;

console.log("--- BUG-PERF-2: FP32 datasheet/fallback & native FP4 TFLOPS ---");
{
  const h100 = gpu("h100-80");
  const a100 = gpu("a100-80");
  const b200 = gpu("b200-192");
  const b300 = gpu("b300-288");
  const gptOss120 = model("gpt-oss-120b");
  const l70 = model("llama-3.3-70b");

  check("H100 FP32 uses datasheet 66.9 TFLOPS (not BF16 989.5)", computeTflops(h100.tflops!, "fp32") === 66.9, String(computeTflops(h100.tflops!, "fp32")));
  check("A100 FP32 uses datasheet 19.5 TFLOPS", computeTflops(a100.tflops!, "fp32") === 19.5, String(computeTflops(a100.tflops!, "fp32")));
  check("omitted fp32 falls back to bf16 / 4", near(computeTflops({ bf16: 400 }, "fp32"), 100));
  if (b300?.tflops && b300.tflops.fp32 === undefined) {
    check("B300 uses bf16 / 4 fallback for fp32", near(computeTflops(b300.tflops, "fp32"), b300.tflops.bf16 / 4));
  }

  check("B200 W4A16 int4 stays conservative at bf16 (2250)", computeTflops(b200.tflops!, "int4") === 2250, String(computeTflops(b200.tflops!, "int4")));
  check("B200 native FP4 uses tflops.fp4 (9000)", computeTflops(b200.tflops!, "int4", true) === 9000, String(computeTflops(b200.tflops!, "int4", true)));
  check("GPU without fp4 field falls back to bf16 even when nativeFp4=true", computeTflops(h100.tflops!, "int4", true) === h100.tflops!.bf16);

  // Every GPU with tflops obeys fp32 <= bf16 <= fp8 <= fp4 (when present).
  const badOrder = GPUS.filter((g) => g.tflops).filter((g) => {
    const t = g.tflops!;
    const fp32 = computeTflops(t, "fp32");
    if (fp32 > t.bf16) return true;
    if (t.fp8 !== undefined && t.fp8 < t.bf16) return true;
    if (t.fp4 !== undefined && t.fp4 < (t.fp8 ?? t.bf16)) return true;
    return false;
  });
  check("every GPU satisfies fp32 <= bf16 <= fp8 <= fp4", badOrder.length === 0, badOrder.map((g) => g.id).join(", "));

  // stepDevice scales fp32 proportionally as well.
  const scaled = stepDevice(h100, 0.5);
  check("stepDevice scales fp32 alongside bf16/fp8", near(scaled.tflops!.fp32!, h100.tflops!.fp32! * 0.5));

  // gpt-oss-120b (mxfp4: true) compute-bound prefill on B200 is faster in int4 than fp8/bf16.
  const devB200 = { tflops: b200.tflops!, bandwidthGBs: b200.bandwidthGBs!, computeEfficiency: computeEfficiency(b200) };
  const pfFp4 = prefillTime(gptOss120, "int4", 32768, devB200, 1);
  const pfFp8 = prefillTime(gptOss120, "fp8", 32768, devB200, 1);
  const pfBf16 = prefillTime(gptOss120, "bf16", 32768, devB200, 1);
  check(
    "gpt-oss-120b (mxfp4) long prefill on B200: int4 < fp8 < bf16",
    pfFp4.seconds < pfFp8.seconds && pfFp8.seconds < pfBf16.seconds,
    `int4=${(pfFp4.seconds * 1000).toFixed(1)}ms fp8=${(pfFp8.seconds * 1000).toFixed(1)}ms bf16=${(pfBf16.seconds * 1000).toFixed(1)}ms`,
  );

  // Non-MXFP4 Llama-3.3-70B int4 compute-bound prefill stays on bf16 TFLOPS (slower than fp8).
  const lPfInt4 = prefillTime(l70, "int4", 16384, devB200, 1);
  const lPfFp8 = prefillTime(l70, "fp8", 16384, devB200, 1);
  const lPfFp32 = prefillTime(l70, "fp32", 4096, devB200, 1);
  const lPfBf16 = prefillTime(l70, "bf16", 4096, devB200, 1);
  check(
    "non-MXFP4 Llama-70B compute-bound prefill: int4 (W4A16) slower than fp8",
    lPfInt4.seconds > lPfFp8.seconds,
    `int4=${(lPfInt4.seconds * 1000).toFixed(1)}ms vs fp8=${(lPfFp8.seconds * 1000).toFixed(1)}ms`,
  );
  check(
    "Llama-70B FP32 prefill on B200 is >10x slower than BF16",
    lPfFp32.seconds > lPfBf16.seconds * 10,
    `fp32=${lPfFp32.seconds.toFixed(2)}s vs bf16=${lPfBf16.seconds.toFixed(3)}s`,
  );
}

console.log("\n--- LIMIT-PERF-3: interconnect-aware all-reduce latency ---");
{
  for (const id of ["h100-80", "h200-141", "b200-192", "mi300x-192"]) {
    check(`${id} uses fast NVLink/IF ALLREDUCE_MS (${ALLREDUCE_MS}ms)`, allReduceMsOf(gpu(id)) === ALLREDUCE_MS, String(allReduceMsOf(gpu(id))));
  }
  for (const id of ["rtx3090-24", "a6000-48"]) {
    check(`${id} uses BRIDGE_ALLREDUCE_MS (${BRIDGE_ALLREDUCE_MS}ms)`, allReduceMsOf(gpu(id)) === BRIDGE_ALLREDUCE_MS, String(allReduceMsOf(gpu(id))));
  }
  for (const id of ["rtx4090-24", "rtx5090-32", "l40s-48", "rtxpro6000-96"]) {
    check(`${id} uses PCIE_ALLREDUCE_MS (${PCIE_ALLREDUCE_MS}ms)`, allReduceMsOf(gpu(id)) === PCIE_ALLREDUCE_MS, String(allReduceMsOf(gpu(id))));
  }

  const l70 = model("llama-3.3-70b");
  const commSxm = stepFloorMs(l70, 2, undefined, allReduceMsOf(gpu("h100-80"))) - stepFloorMs(l70, 1);
  const comm4090 = stepFloorMs(l70, 2, undefined, allReduceMsOf(gpu("rtx4090-24"))) - stepFloorMs(l70, 1);
  check("Llama-70B TP=2 comm floor: H100 SXM = 2.24ms", near(commSxm, 80 * 2 * ALLREDUCE_MS), `${commSxm.toFixed(2)}ms`);
  check("Llama-70B TP=2 comm floor: RTX 4090 PCIe = 8.80ms", near(comm4090, 80 * 2 * PCIE_ALLREDUCE_MS), `${comm4090.toFixed(2)}ms`);

  // Identical bandwidth/compute device: PCIe allReduceMs slows TP=2 decodeStep by exactly 80*2*(0.055-0.014) = 6.56ms.
  const baseDev = stepDevice(gpu("h100-80"));
  const stepFast = decodeStep({ arch: l70, weightDtype: "fp8", kvDtype: "fp16", contextLength: 2048 }, 1, { ...baseDev, allReduceMs: ALLREDUCE_MS }, 2)!;
  const stepPcie = decodeStep({ arch: l70, weightDtype: "fp8", kvDtype: "fp16", contextLength: 2048 }, 1, { ...baseDev, allReduceMs: PCIE_ALLREDUCE_MS }, 2)!;
  check(
    "TP=2 decodeStep delta equals 2*L*(PCIE - NVLINK) = 6.56ms",
    near(stepPcie.stepMs - stepFast.stepMs, 80 * 2 * (PCIE_ALLREDUCE_MS - ALLREDUCE_MS), 1e-4),
    `delta=${(stepPcie.stepMs - stepFast.stepMs).toFixed(3)}ms`,
  );
}

console.log("\n--- LIMIT-PLAN-2: continuous-batching / chunked-prefill TTFT contention ---");
{
  const l8 = model("llama-3.1-8b");
  const h100 = gpu("h100-80");
  const devH100 = { tflops: h100.tflops!, bandwidthGBs: h100.bandwidthGBs!, computeEfficiency: computeEfficiency(h100), layerMs: h100.layerMs, allReduceMs: allReduceMsOf(h100) };
  const idleAt = (tokens: number, tp: number) => prefillTime(l8, "bf16", tokens, devH100, tp).seconds;

  const heavy = planOptions(
    { arch: l8, weightDtype: "bf16", kvDtype: "fp16", maxModelLen: 8192 },
    { rps: 20, promptTokens: 256, outputTokens: 2048, sharedPrefix: 0, ttftS: 2.0, tpotMs: 50 },
    h100,
  ).options[0];
  const idleHeavyS = idleAt(256, heavy.tp);
  check(
    "loaded decode stretches single-chunk TTFT by >= ~0.5 * tpotMs above idle prefill",
    heavy.ttftS - idleHeavyS >= (0.45 * heavy.tpotMs) / 1000,
    `tp=${heavy.tp} ttft=${(heavy.ttftS * 1000).toFixed(2)}ms idle=${(idleHeavyS * 1000).toFixed(2)}ms tpot=${heavy.tpotMs.toFixed(2)}ms`,
  );

  // Near-idle workload (rps = 1e-6) adds virtually zero decode wait.
  const quiet = planOptions(
    { arch: l8, weightDtype: "bf16", kvDtype: "fp16", maxModelLen: 8192 },
    { rps: 1e-6, promptTokens: 256, outputTokens: 2048, sharedPrefix: 0, ttftS: 2.0, tpotMs: 50 },
    h100,
  ).options.find((o) => o.tp === 1 && o.pp === 1)!;
  const idleQuietS = idleAt(256, 1);
  check(
    "near-idle RPS keeps TTFT equal to idle prefill",
    Math.abs(quiet.ttftS - idleQuietS) < 0.001,
    `quiet=${(quiet.ttftS * 1000).toFixed(3)}ms idle=${(idleQuietS * 1000).toFixed(3)}ms`,
  );

  // Output-free (embedding / prefill-only) workload adds zero decode contention.
  const embedOnly = planOptions(
    { arch: l8, weightDtype: "bf16", kvDtype: "fp16", maxModelLen: 8192 },
    { rps: 1, promptTokens: 256, outputTokens: 0, sharedPrefix: 0, ttftS: 2.0, tpotMs: 50 },
    h100,
  ).options.find((o) => o.tp === 1 && o.pp === 1)!;
  check(
    "outputTokens=0 produces tpotMs=0 and no decode contention",
    embedOnly.tpotMs === 0 && embedOnly.ttftS - idleQuietS < 0.001,
    `ttft=${(embedOnly.ttftS * 1000).toFixed(3)}ms idle=${(idleQuietS * 1000).toFixed(3)}ms`,
  );

  // Multi-chunk prompt (16,384 tokens vs H100 8,192-token chunk = 2 chunks) adds ~1.5 * tpotMs at active decode.
  const multi = planOptions(
    { arch: l8, weightDtype: "bf16", kvDtype: "fp16", maxModelLen: 32768 },
    { rps: 1.5, promptTokens: 16384, outputTokens: 2048, sharedPrefix: 0, ttftS: 5.0, tpotMs: 80 },
    h100,
  ).options.find((o) => o.tp === 1);
  const idleMultiS = idleAt(16384, 1);
  check(
    "multi-chunk prompt (2 chunks) includes extra interleaved decode-step wait (>= 1.4 * tpotMs)",
    !!multi && multi.ttftS - idleMultiS >= (1.4 * multi.tpotMs) / 1000,
    multi ? `delta=${((multi.ttftS - idleMultiS) * 1000).toFixed(1)}ms, 1.5*tpot=${(1.5 * multi.tpotMs).toFixed(1)}ms` : "no tp=1 option",
  );

  // Monotonicity across rising RPS.
  let prevGpus = 0;
  let monoOk = true;
  for (const rps of [0.5, 1, 2, 5, 10, 20, 40, 80, 120]) {
    const best = planOptions(
      { arch: l8, weightDtype: "bf16", kvDtype: "fp16", maxModelLen: 8192 },
      { rps, promptTokens: 512, outputTokens: 1024, sharedPrefix: 0, ttftS: 1.0, tpotMs: 40 },
      h100,
    ).options[0]?.gpus ?? 0;
    if (best < prevGpus) monoOk = false;
    prevGpus = best;
  }
  check("planOptions GPU count remains monotonically non-decreasing across RPS", monoOk);
}

console.log("\n--- LIMIT-PP-1: unsharded embed_tokens / lm_head under PP > 1 ---");
{
  const g3 = model("gemma-3-27b"); // L=62, tied embedding = 262208 * 5376 * 2 B = 2.625 GiB
  const rtx = gpu("rtx4090-24");
  const batch = batchFor(rtx);
  const totalW = weightsBytes(g3, "bf16");
  const tableB = g3.vocabSize! * g3.hiddenSize * 2;
  const layerW = totalW - tableB; // tied: 1 copy in weightsBytes
  // stageCounts(62, 4) = [15, 16, 16, 15]
  const expectedStageW = Math.max((15 / 62) * layerW + tableB, (16 / 62) * layerW);
  const kvStage = kvReservedPerSeq(g3, "fp16", 8192, batch.tokens, 1) * (16 / 62);
  const expectedPerGpu = (expectedStageW + kvStage) / BYTES_PER_GIB + overheadPerGpu(g3, batch, 1).totalGiB + 0.5;
  const pp4 = layoutsOn({ arch: g3, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 1, batch }, usableGiB(rtx), 4)
    .find((f) => f.layout.pp === 4 && f.layout.tp === 1)!;
  const uniformPerGpu = ((totalW * (16 / 62) + kvStage) / BYTES_PER_GIB) + overheadPerGpu(g3, batch, 1).totalGiB + 0.5;
  check(
    "Gemma-3-27B PP=4 exact edge-stage weight matches stageCounts [15,16,16,15] + tied table",
    near(pp4.layout.perGpuGiB, expectedPerGpu, 1e-6) && pp4.layout.perGpuGiB > uniformPerGpu + 1.0,
    `got=${pp4.layout.perGpuGiB.toFixed(3)} expected=${expectedPerGpu.toFixed(3)} uniform=${uniformPerGpu.toFixed(3)} GiB`,
  );

  // TP=2, PP=2 shards edge table by 1/2 (VocabParallelEmbedding / ParallelLMHead).
  const pp2tp2 = layoutsOn({ arch: g3, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 1, batch }, usableGiB(rtx), 4)
    .find((f) => f.layout.pp === 2 && f.layout.tp === 2)!;
  const expectedTp2W = (31 / 62) * (layerW / 2) + tableB / 2;
  const kvTp2 = kvReservedPerSeq(g3, "fp16", 8192, batch.tokens, 2) * (31 / 62);
  const expectedTp2GiB = (expectedTp2W + kvTp2) / BYTES_PER_GIB + overheadPerGpu(g3, batch, 2).totalGiB;
  check(
    "Gemma-3-27B TP=2 · PP=2 shards edge table by 1/tp",
    near(pp2tp2.layout.perGpuGiB, expectedTp2GiB, 1e-6),
    `got=${pp2tp2.layout.perGpuGiB.toFixed(3)} expected=${expectedTp2GiB.toFixed(3)} GiB`,
  );

  // Untied model: 2 tables deducted from layerW, 1 placed on stage 0 and 1 on stage pp-1.
  const q7 = model("qwen2.5-7b"); // L=28, untied vocab=152064, h=3584, int4 keeps 16-bit tables
  const q7W = weightsBytes(q7, "int4");
  const q7Table = q7.vocabSize! * q7.hiddenSize * 2;
  const q7LayerW = q7W - 2 * q7Table;
  const q7Pp4 = layoutsOn({ arch: q7, weightDtype: "int4", kvDtype: "fp16", contextLength: 4096, concurrency: 1, batch }, usableGiB(rtx), 4)
    .find((f) => f.layout.pp === 4 && f.layout.tp === 1)!;
  const q7ExpectedW = (7 / 28) * q7LayerW + q7Table;
  const q7Kv = kvReservedPerSeq(q7, "fp16", 4096, batch.tokens, 1) * (7 / 28);
  const q7Expected = (q7ExpectedW + q7Kv) / BYTES_PER_GIB + overheadPerGpu(q7, batch, 1).totalGiB + 0.5;
  check(
    "Qwen2.5-7B INT4 (untied) PP=4 keeps 16-bit embed/lm_head on edge stages",
    near(q7Pp4.layout.perGpuGiB, q7Expected, 1e-6),
    `got=${q7Pp4.layout.perGpuGiB.toFixed(3)} expected=${q7Expected.toFixed(3)} GiB`,
  );

  // PP=1 still matches calculate() identically.
  const c1 = calculate({ arch: g3, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 1, batch, gpus: 1 });
  const l1 = layoutsOn({ arch: g3, weightDtype: "bf16", kvDtype: "fp16", contextLength: 8192, concurrency: 1, batch }, usableGiB(gpu("h100-80")), 1)[0];
  check("PP=1 layout matches calculate().perGpuGiB exactly", near(l1.layout.perGpuGiB, c1.perGpuGiB, 1e-9));
}

console.log("\n--- Live hf.ts MLA headDim / vHeadDim alignment ---");
{
  const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));

  const dsv3 = archFromConfig(load("./fixtures/configs/deepseek-ai_DeepSeek-V3.json"), 684.5e9)!;
  check("DeepSeek-V3 config resolves headDim=192, vHeadDim=128", resolveHeadDim(dsv3) === 192 && dsv3.vHeadDim === 128, `hd=${dsv3.headDim} v=${dsv3.vHeadDim}`);
  check("DeepSeek-V3 MLA KV cache unchanged (70272 B/tok in bf16)", kvBytesPerToken(dsv3, "bf16") === 70272, String(kvBytesPerToken(dsv3, "bf16")));

  const glm5 = archFromConfig(load("./fixtures/configs/zai-org_GLM-5.json"), 744e9)!;
  check("GLM-5 overrides bogus head_dim=64 with qk_nope+qk_rope=256 (vHeadDim omitted)", glm5.headDim === 256 && glm5.vHeadDim === undefined, `hd=${glm5.headDim} v=${glm5.vHeadDim}`);

  const glm53 = archFromConfig(load("./fixtures/configs-regression/zai-org--GLM-5.3-Flash.config.json"), 100e9)!;
  check("GLM-5.3-Flash (qk_rope=0, head_dim=0) resolves headDim=256 (vHeadDim omitted)", glm53.headDim === 256 && glm53.vHeadDim === undefined, `hd=${glm53.headDim} v=${glm53.vHeadDim}`);

  const kimiLin = archFromConfig(load("./fixtures/configs-regression/moonshotai--Kimi-Linear-48B-A3B-Instruct.config.json"), 48e9)!;
  check("Kimi-Linear overrides default head_dim=72 with 192 and preserves vHeadDim=128", kimiLin.headDim === 192 && kimiLin.vHeadDim === 128, `hd=${kimiLin.headDim} v=${kimiLin.vHeadDim}`);

  const v41 = archFromConfig(load("./fixtures/configs/deepseek-ai_DeepSeek-V4.1-Flash.json"), 300e9)!;
  check("DeepSeek-V4.1-Flash (no kv_lora_rank) keeps headDim=512 untouched", v41.headDim === 512, String(v41.headDim));

  // Synthetic non-MLA check: if kv_lora_rank present without qk_rope_head_dim, v_head_dim is ignored.
  const partial: ModelArch = archFromConfig({ num_hidden_layers: 8, hidden_size: 1024, num_attention_heads: 8, kv_lora_rank: 128, v_head_dim: 64 }, 1e9)!;
  check("partial MLA config missing qk_rope_head_dim leaves vHeadDim unset", partial.vHeadDim === undefined);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
