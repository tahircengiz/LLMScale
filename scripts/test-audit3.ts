// Audit phase 3b (2026-10-16): the speed and overhead model against measurements.
// Run: node scripts/test-audit3.ts
//
// Measured here: `vllm serve` on X570's RTX 4070 Ti, prompts as token ids. Speeds are
// vLLM 0.36.0's (scripts/fixtures/vllm/calib-rtx4070ti-2026-12-30.json; method in
// docs/olcum-vllm-0.36-2026-12-30.md); the startups here are 0.31.0's, read by its own
// rules (calib-rtx4070ti-2026-10-16.json; docs/audit-2026-10-15/
// olcum-kampanyasi-2026-10-16.md). 0.36.0's startups are in test-vllmlog.ts.
// Published: docs/audit-2026-10-15/hiz-kaynaklari.md (speeds) and vllm-loglari.md
// (startup logs). Every check states its tolerance; where the model is still only an
// upper bound (K13), the check pins how far the measurement may fall below it.

import { readdirSync, readFileSync } from "node:fs";
import { archFromConfig, resolveModel, storedTiedHead, visionEncoder } from "../src/lib/hf.ts";
import { BYTES_PER_GIB, mxfp4Pad, weightsBytes, weightsOnGpu, type Dtype, type ModelArch } from "../src/lib/calc.ts";
import { decodeStep, CONSUMER_LAYER_MS, prefillTime, REQUEST_MS, stepFloorMs, weightBytesRead } from "../src/lib/perf.ts";
import { mxfp4Kernel, overheadPerGpu, overheadRulesOf, vllmBatch } from "../src/lib/overhead.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { batchFor, computeEfficiency, GPUS, stepDevice } from "../src/lib/gpus.ts";
import { overheadFromLog, parseVllmLog } from "../src/lib/vllmLog.ts";
import { decodeState, encodeState } from "../src/lib/urlState.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}
const GiB = BYTES_PER_GIB;
const known = (id: string) => KNOWN_MODELS.find((m) => m.id === id)!;
const gpu = (id: string) => GPUS.find((g) => g.id === id)!;
const within = (ours: number, theirs: number, tol: number) => Math.abs(ours / theirs - 1) <= tol;
const pct = (ours: number, theirs: number) => `${ours.toFixed(2)} vs ${theirs.toFixed(2)} (${((ours / theirs - 1) * 100).toFixed(0)}%)`;

const cal = JSON.parse(readFileSync(new URL("./fixtures/vllm/calib-rtx4070ti-2026-10-16.json", import.meta.url), "utf8"));
const cal36 = JSON.parse(readFileSync(new URL("./fixtures/vllm/calib-rtx4070ti-2026-12-30.json", import.meta.url), "utf8"));
const dev = { ...(cal36.device as { bandwidthGBs: number; tflops: { bf16: number; fp8: number }; computeEfficiency: number }), layerMs: CONSUMER_LAYER_MS };
type Run = {
  tag: string; id: string; weightDtype: Dtype; kind: "dense" | "moe" | "vl"; params: number; shippedBytes?: number; config: any; startup?: any;
  api?: { ttftMs: Record<string, number>; itlMs: Record<string, number> };
};
const runs = cal.models as Run[];
const timed = (cal36.models as Run[]).filter((x) => x.api && x.kind !== "vl");
const archOf = (r: Run): ModelArch => {
  const a = archFromConfig(r.config, r.params)!;
  return r.shippedBytes ? { ...a, shipped: { dtype: r.weightDtype, bytes: r.shippedBytes } } : a;
};
// Sequences of 128 tokens that generate 129: 192 held on average over the steps measured.
const CTX = 192;

console.log("--- E5: gpt-oss as vLLM loads it ---");
{
  const o120 = known("gpt-oss-120b"), o20 = known("gpt-oss-20b");
  check("gpt-oss-120b's files: 60.77 GiB, attention and embeddings in BF16", Math.abs(weightsBytes(o120, "int4") / GiB - 60.77) < 0.01);
  check("…where every weight at 4.25 bits made 59.39", Math.abs(weightsBytes({ ...o120, mxfp4: undefined, shipped: undefined }, "int4") / GiB - 59.39) < 0.01);
  check("MXFP4 kernel per card: TRT-LLM, Triton, Marlin, ROCm",
    mxfp4Kernel("B200 180GB") === "trtllm" && mxfp4Kernel("H100 SXM 80GB") === "triton" && mxfp4Kernel("GH200 96GB") === "triton" &&
    mxfp4Kernel("RTX 5090") === "marlin" && mxfp4Kernel("NVIDIA L40S") === "marlin" && mxfp4Kernel("AMD MI300X") === "rocm" && mxfp4Kernel("Apple M4 Max (128GB)") === undefined);
  // vLLM's "Model loading took" per rank (vllm-loglari.md rows 6, 13, 19); within 2%.
  const logs: [string, ModelArch, string, number, number][] = [
    ["#6 gpt-oss-120b, H100 TP2 (v0.23)", o120, "H100 SXM 80GB", 2, 31.36],
    ["#13 gpt-oss-120b, A100 TP2, Marlin (v0.11)", o120, "A100 80GB", 2, 34.38],
    ["#19 gpt-oss-20b, L40S, Marlin (v0.11)", o20, "NVIDIA L40S", 1, 13.72],
  ];
  for (const [name, a, card, tp, log] of logs) {
    const ours = weightsOnGpu(a, "int4", tp, vllmBatch(80, card)) / GiB;
    check(`${name}: within 2% of the log`, within(ours, log, 0.02), pct(ours, log) + " GiB");
  }
  // Row 9 (GH200, v0.16, 64.38 GiB) predates the Triton path's padding rule in 0.31.
  const gh = weightsOnGpu(o120, "int4", 1, vllmBatch(96, "GH200 96GB")) / GiB;
  check("GH200 at TP1: 0.31's Triton kernel pads nothing at 2880", Math.abs(gh - 60.77) < 0.01, gh.toFixed(2));
  const b200 = weightsOnGpu(o120, "int4", 1, vllmBatch(180, "B200 180GB")) / GiB;
  check("B200 pads hidden to 3072 and experts to 2944: +9% on the experts", b200 > 65.5 && b200 < 66.5, b200.toFixed(2));
  // Expert parallelism holds whole experts, padded as at TP1; tensor parallelism pads
  // each GPU's slice of the expert width, here 1440 to 1536 on B200.
  check("B200: whole experts pad by 3072/2880 × 2944/2880", Math.abs(mxfp4Pad(o120, "trtllm", 1) - (3072 / 2880) * (2944 / 2880)) < 1e-12);
  check("…a TP2 slice by 3072/2880 × 1536/1440", Math.abs(mxfp4Pad(o120, "trtllm", 2) - (3072 / 2880) * (1536 / 1440)) < 1e-12);
  check("…and nothing pads a model without MXFP4", mxfp4Pad(known("llama-3.1-8b"), "trtllm", 2) === 1);
  // Sized at BF16 or FP8, gpt-oss's weights are no longer MXFP4: nothing to pad
  // (the phase-3b release review found 19 GiB added on an A100).
  const a100 = vllmBatch(80, "A100 80GB");
  check("…nor gpt-oss sized at BF16 or FP8", ["bf16", "fp8"].every((d) => weightsOnGpu(o120, d as Dtype, 1, a100) === weightsBytes(o120, d as Dtype)));
  const url = decodeState(encodeState({ hfId: "", arch: o120, weightDtype: "int4", kvDtype: "bf16", contextLength: 8192, concurrency: 1 } as any));
  check("the MXFP4 flag survives the URL", url.arch?.mxfp4 === true);
}

console.log("\n--- D1: decode on the RTX 4070 Ti, through vllm serve ---");
{
  let worst = 0;
  for (const r of timed) {
    const a = archOf(r);
    for (const [b, ms] of Object.entries(r.api!.itlMs)) {
      const ours = decodeStep({ arch: a, weightDtype: r.weightDtype, kvDtype: "bf16", contextLength: CTX }, +b, dev)!.stepMs;
      const ratio = ours / ms;
      // A MoE's tokens share experts more than uniform routing assumes, so from 4 to
      // 32 sequences the model reads more than vLLM does: allowed 25% slow there.
      const mid = r.kind === "moe" && +b >= 4 && +b <= 32;
      const ok = mid ? ratio >= 0.9 && ratio <= 1.25 : Math.abs(ratio - 1) <= 0.1;
      if (!mid) worst = Math.max(worst, Math.abs(ratio - 1));
      check(`${r.tag}, ${b} seq: ${mid ? "−10%…+25%" : "within 10%"}`, ok, `${ours.toFixed(2)} vs ${ms.toFixed(2)} ms`);
    }
  }
  console.log(`      worst outside the MoE mid-batch range: ${(worst * 100).toFixed(1)}%`);
  // The finding: a pure bandwidth ceiling was up to twice too fast for small and MoE models.
  const g = timed.find((x) => x.tag === "granite-1b-a400m")!;
  const ceiling = decodeStep({ arch: archOf(g), weightDtype: "bf16", kvDtype: "bf16", contextLength: CTX }, 1, dev)!.stepMs - stepFloorMs(archOf(g), 1, CONSUMER_LAYER_MS);
  check("granite-1b-a400m: the reads alone fall well short of the measured step", ceiling < g.api!.itlMs["1"] * 0.75, `${ceiling.toFixed(2)} of ${g.api!.itlMs["1"].toFixed(2)} ms`);
}

console.log("\n--- D4: time to first token on the RTX 4070 Ti ---");
{
  for (const r of timed) {
    const a = archOf(r);
    for (const [p, ms] of Object.entries(r.api!.ttftMs)) {
      const ours = prefillTime(a, r.weightDtype, +p, dev).seconds * 1000;
      if (r.kind === "moe") {
        // K13: a MoE's prompt reading stays an upper bound — its expert matmuls run
        // below the dense rate; measured up to 2x slower than the model.
        check(`${r.tag}, ${p} tokens: upper bound, measured within 2x`, ours <= ms * 1.15 && ms <= ours * 2, `${ours.toFixed(1)} vs ${ms.toFixed(1)} ms`);
      } else {
        check(`${r.tag}, ${p} tokens: within 30%`, Math.abs(ours / ms - 1) <= 0.3, `${ours.toFixed(1)} vs ${ms.toFixed(1)} ms`);
      }
    }
  }
  const q = timed.find((x) => x.tag === "qwen3-0.6b")!;
  const t512 = prefillTime(archOf(q), "bf16", 512, dev).seconds * 1000;
  check("Qwen3-0.6B, 512 tokens: the fixed cost is in it, not the passes alone", t512 > 12 && within(t512, q.api!.ttftMs["512"], 0.2), `${t512.toFixed(1)} vs ${q.api!.ttftMs["512"].toFixed(1)} ms`);
  check("a request's fixed cost is in every first token", prefillTime(archOf(q), "bf16", 1, dev).seconds * 1000 > REQUEST_MS);
}

console.log("\n--- D1/D4 against published single-GPU figures (NVIDIA NIM, TRT-LLM) ---");
{
  const l8 = known("llama-3.1-8b");
  const step = (id: string, wd: Dtype, ctx: number, b = 1, g = 1) => {
    const x = gpu(id);
    return decodeStep({ arch: l8, weightDtype: wd, kvDtype: "bf16", contextLength: ctx }, b, { tflops: x.tflops, bandwidthGBs: x.bandwidthGBs!, computeEfficiency: 0.6 }, g)!.stepMs;
  };
  const pts: [string, number, number][] = [
    ["N1 8B FP8, H100", step("h100-80", "fp8", 1500), 4.53],
    ["N2 8B BF16, H100", step("h100-80", "bf16", 1500), 6.52],
    ["N3 8B FP8, L40S", step("l40s-48", "fp8", 1500), 13.97],
    ["N3 8B BF16, L40S", step("l40s-48", "bf16", 1500), 22.05],
    ["N4 8B FP8, H200", step("h200-141", "fp8", 1500), 4.24],
  ];
  for (const [n, ours, theirs] of pts) check(`${n}, batch 1: within 15%`, within(ours, theirs, 0.15), `${ours.toFixed(2)} vs ${theirs} ms`);
  const h100 = gpu("h100-80");
  const ttft = (wd: Dtype, p: number) => prefillTime(l8, wd, p, { tflops: h100.tflops!, bandwidthGBs: h100.bandwidthGBs!, computeEfficiency: 0.6 }).seconds * 1000;
  check("N2b 8B BF16, H100, 200-token prompt: within 15%", within(ttft("bf16", 200), 11.96, 0.15), `${ttft("bf16", 200).toFixed(1)} vs 11.96 ms`);
  check("N1 8B FP8, H100, 1k prompt: within 15%", within(ttft("fp8", 1000), 19.03, 0.15), `${ttft("fp8", 1000).toFixed(1)} vs 19.03 ms`);
}

console.log("\n--- D2: several GPUs, two all-reduces per layer ---");
{
  const l70 = known("llama-3.3-70b"), l405 = known("llama-3.1-405b");
  const step = (a: ModelArch, id: string, g: number, ctx: number) => {
    const x = gpu(id);
    return decodeStep({ arch: a, weightDtype: "fp8", kvDtype: "bf16", contextLength: ctx }, 1, { tflops: x.tflops, bandwidthGBs: x.bandwidthGBs!, computeEfficiency: 0.6 }, g)!.stepMs;
  };
  const pts: [string, number, number][] = [
    ["N7 70B FP8, 2x H100 (NIM)", step(l70, "h100-80", 2, 1500), 18.67],
    ["N8 70B FP8, 4x H100 (NIM)", step(l70, "h100-80", 4, 1500), 14.24],
    ["A1 70B FP8, 8x MI300X (vLLM)", step(l70, "mi300x-192", 8, 1100), 9.3],
    ["A2 70B FP8, 8x H100 (TRT-LLM)", step(l70, "h100-80", 8, 1100), 10.2],
    ["A3 405B FP8, 8x MI300X (vLLM)", step(l405, "mi300x-192", 8, 1100), 25.3],
    ["A3 405B FP8, 8x H100 (TRT-LLM)", step(l405, "h100-80", 8, 1100), 28.8],
  ];
  for (const [n, ours, theirs] of pts) check(`${n}: within 15%`, within(ours, theirs, 0.15), `${ours.toFixed(2)} vs ${theirs} ms`);
  // The audit's case: 8 GPUs were taken as eight times the bandwidth, 3x too fast.
  check("8x H100 on 70B is no longer three times the measured speed", step(l70, "h100-80", 8, 1100) > 10.2 * 0.85);
}

console.log("\n--- D1: MoE models elsewhere (other engines; a check, not a fit) ---");
{
  const one = (a: ModelArch, id: string, ctx: number) => {
    const x = gpu(id);
    return decodeStep({ arch: a, weightDtype: "int4", kvDtype: "bf16", contextLength: ctx }, 1, stepDevice(x))!.perUser;
  };
  const o20 = known("gpt-oss-20b"), o120 = known("gpt-oss-120b");
  // llama.cpp's tg128 (G1, G3): 649 and 514 tok/s were shown, 282 and 196 measured.
  check("gpt-oss-20b, RTX 5090: within 30% of llama.cpp's 282 tok/s (our step is vLLM 0.36's, measured on a GeForce card)", within(one(o20, "rtx5090-32", 64), 282.51, 0.3), one(o20, "rtx5090-32", 64).toFixed(0));
  check("gpt-oss-120b, RTX PRO 6000: within 15% of 196 tok/s", within(one(o120, "rtxpro6000-96", 64), 196.31, 0.15), one(o120, "rtxpro6000-96", 64).toFixed(0));
}

console.log("\n--- C4: the vision encoder's profiling peak ---");
{
  const vl = runs.find((x) => x.kind === "vl" && x.id === "Qwen/Qwen2.5-VL-3B-Instruct")!;
  const a = archOf(vl);
  check("Qwen2.5-VL reads as one 16,384-token item of 65,536 patches", a.vision?.tokens === 16384 && a.vision.patches === 65536 && a.vision.hidden === 1280);
  // What vLLM's encoder profiling costs: the KV cache it leaves against the same
  // model with --skip-mm-profiling, at the 12 GB card's 2,048 tokens.
  for (const v of cal.vision as { tag: string; id: string; deltaGiB: number; items: string }[]) {
    const ar = archOf(runs.find((x) => x.id === v.id)!);
    const batch = { tokens: 2048, seqs: 256, rules: overheadRulesOf("0.31.0") };
    const delta = overheadPerGpu(ar, batch).visionGiB;
    check(`${v.tag} (${v.items}): the encoder's share within 0.25 GiB of vLLM's`, Math.abs(delta - v.deltaGiB) <= 0.25, `${delta.toFixed(2)} vs ${v.deltaGiB} GiB`);
  }
  const g3 = archOf(runs.find((x) => x.id === "unsloth/gemma-3-4b-it")!);
  check("Gemma 3's SigLIP: 4,096 patches pooled to 256 tokens", g3.vision?.patches === 4096 && g3.vision.tokens === 256);
  // The budget holds as many images as max_num_batched_tokens has room for: eight
  // on a 12 GB card, 64 at a B200's 16,384 tokens; Qwen-VL's one video fills any budget.
  const share = (a: ModelArch, t: number) => overheadPerGpu(a, { tokens: t, seqs: 256, rules: overheadRulesOf("0.31.0") }).visionGiB;
  check("Gemma 3's share grows with the budget", Math.abs(share(g3, 16384) / share(g3, 2048) - 8) < 1e-9);
  check("Qwen-VL's does not", Math.abs(share(a, 16384) - share(a, 2048)) < 1e-9);
  check("a text-only config has no encoder", visionEncoder({ hidden_size: 4096 }) === undefined);
  const url = decodeState(encodeState({ hfId: "", arch: a, weightDtype: "bf16", kvDtype: "bf16", contextLength: 8192, concurrency: 1 } as any));
  check("the encoder survives the URL", JSON.stringify(url.arch?.vision) === JSON.stringify(a.vision));
}

console.log("\n--- Strix Halo (GTR9): vLLM ROCm, eager, measured 2026-10-17 ---");
{
  const sx = JSON.parse(readFileSync(new URL("./fixtures/vllm/calib-strixhalo-2026-10-17.json", import.meta.url), "utf8"));
  const strix = gpu("amd-strixhalo-128");
  const d = { tflops: strix.tflops!, bandwidthGBs: strix.bandwidthGBs!, computeEfficiency: computeEfficiency(strix), layerMs: strix.layerMs };
  check("the device carries its measured constants", strix.layerMs === 0.36 && computeEfficiency(strix) === 0.34);
  for (const r of sx.models as Run[]) {
    const a = archOf(r);
    const one = decodeStep({ arch: a, weightDtype: r.weightDtype, kvDtype: "bf16", contextLength: CTX }, 1, d)!.stepMs;
    check(`${r.tag}, one sequence: within 15%`, within(one, r.api!.itlMs["1"], 0.15), `${one.toFixed(1)} vs ${r.api!.itlMs["1"].toFixed(1)} ms`);
    // Past four sequences ROCm leaves its skinny GEMV kernels for general GEMMs and
    // the step jumps: still an upper bound (K13), measured within 2.5x.
    for (const b of ["8", "32"]) {
      const ours = decodeStep({ arch: a, weightDtype: r.weightDtype, kvDtype: "bf16", contextLength: CTX }, +b, d)!.stepMs;
      const ms = r.api!.itlMs[b];
      check(`${r.tag}, ${b} sequences: upper bound, measured within 2.5x`, ours <= ms * 1.1 && ms <= ours * 2.5, `${ours.toFixed(1)} vs ${ms.toFixed(1)} ms`);
    }
    const long = prefillTime(a, r.weightDtype, 4096, d).seconds * 1000;
    if (r.kind === "dense") check(`${r.tag}, 4,096-token prompt: within 15%`, within(long, r.api!.ttftMs["4096"], 0.15), `${long.toFixed(0)} vs ${r.api!.ttftMs["4096"].toFixed(0)} ms`);
    for (const p of ["64", "256"]) {
      const ours = prefillTime(a, r.weightDtype, +p, d).seconds * 1000;
      const ms = r.api!.ttftMs[p];
      // Short prompts run slower still on ROCm (and a MoE's more so): an upper bound.
      check(`${r.tag}, ${p}-token prompt: upper bound, measured within 3.2x`, ours <= ms * 1.15 && ms <= ours * 3.2, `${ours.toFixed(0)} vs ${ms.toFixed(0)} ms`);
    }
  }
  // The audit's case: 108 tok/s shown where vLLM-ROCm ran 31.8 (now 32.7 here).
  const awq = (sx.models as Run[]).find((x) => x.kind === "moe")!;
  const perUser = decodeStep({ arch: archOf(awq), weightDtype: "int4", kvDtype: "bf16", contextLength: 512 }, 1, d)!.perUser;
  check("Qwen3-30B-A3B AWQ: no longer three times vLLM-ROCm's speed", perUser < 40, `${perUser.toFixed(1)} tok/s`);
  const overhead = overheadPerGpu(archOf(awq), batchFor(strix)).totalGiB;
  const st = awq.startup;
  const spent = st.requestedGiB - st.weightsGiB - st.kvGiB;
  check("Qwen3-30B-A3B AWQ startup: overhead within 0.5 GiB (eager mode; the estimate still counts graphs)", Math.abs(overhead - spent) <= 0.5, `${overhead.toFixed(2)} vs ${spent.toFixed(2)} GiB`);
}

console.log("\n--- overhead.ts against the 2026-10-16 startups (scripts/fixtures/vllm/1016-*.txt) ---");
{
  // What vLLM spent outside the weights and the KV cache, against overheadPerGpu at
  // the run's batch. Single GPU; MoE and multimodal models new since the 10-13 set.
  // With --skip-mm-profiling ("skip") the encoder's share is left out.
  const logs: [string, string, number, boolean?][] = [
    ["1016-qwen3-1.7b", "qwen3-1.7b", 0.15],
    ["1016-granite-1b-a400m", "granite-1b-a400m", 0.15],
    ["1016-granite-3b-a800m", "granite-3b-a800m", 0.15],
    // Marlin's MoE path holds ~0.2 GiB more than the forward-pass term at 2,048 tokens.
    ["1016-qwen1.5-moe-gptq", "qwen1.5-moe-gptq", 0.25],
    // Qwen2.5-VL keeps ~0.12 GiB more beside its weights than the runtime term.
    ["1016-qwen2.5-vl-3b", "qwen2.5-vl-3b", 0.3],
    ["1016-qwen2.5-vl-3b-skip", "qwen2.5-vl-3b", 0.2, true],
    ["1016-gemma-3-4b", "gemma-3-4b", 0.2],
    // Was 2.07 GiB against 0.97: the 262k-entry table counted for a multimodal model.
    ["1016-gemma-3-4b-skip", "gemma-3-4b", 0.15, true],
  ];
  for (const [file, tag, tol, skip] of logs) {
    const p = parseVllmLog(readFileSync(new URL(`./fixtures/vllm/${file}.txt`, import.meta.url), "utf8"));
    const r = runs.find((x) => x.tag === tag)!;
    const o = overheadPerGpu(archOf(r), { tokens: p.maxNumBatchedTokens ?? 2048, seqs: 256, rules: overheadRulesOf(p.version) });
    const ours = skip ? o.totalGiB - o.visionGiB : o.totalGiB;
    const theirs = overheadFromLog(p)!;
    check(`${file}: within ${tol} GiB`, Math.abs(ours - theirs) <= tol, `${ours.toFixed(2)} vs ${theirs.toFixed(2)} GiB`);
  }
  // The embedding table's copy belongs to a text-only model's profile, not to a
  // multimodal one's (overhead.ts): Gemma 3 4B's 262k × 2560 table is 1.25 GiB.
  const g4 = archOf(runs.find((x) => x.tag === "gemma-3-4b")!);
  const table = (2 * g4.vocabSize! * g4.hiddenSize) / GiB;
  const act = (a: ModelArch) => overheadPerGpu(a, { tokens: 2048, seqs: 256, rules: overheadRulesOf("0.31.0") });
  check("Gemma 3 4B: no embedding-table copy in its profile", act(g4).activationGiB - act(g4).visionGiB < 0.2 && Math.abs(table - 1.25) < 0.01,
    `${(act(g4).activationGiB - act(g4).visionGiB).toFixed(2)} GiB`);
  check("…which 0.31's rules count for the same shape without its encoder", Math.abs(act({ ...g4, vision: undefined }).activationGiB - table) < 1e-9);
  // Under 0.36.0 only a model vLLM runs through its Transformers backend holds it.
  const now = (a: ModelArch) => overheadPerGpu(a, { tokens: 2048, seqs: 1 }).activationGiB;
  const plain = { ...g4, vision: undefined };
  check("…and 0.36's only through the Transformers backend", now(plain) < table / 2 && Math.abs(now({ ...plain, transformersBackend: true }) - table) < 1e-9);
  // The sampler's logits, one row per sequence, outweigh the forward pass for a
  // large vocabulary at many sequences and few tokens.
  const many = overheadPerGpu(g4, { tokens: 1024, seqs: 1024 });
  check("…and its logits set the peak at 1,024 sequences of 1,024 tokens", Math.abs(many.activationGiB - many.visionGiB - (overheadRulesOf().logitBytes * 1024 * g4.vocabSize!) / GiB) < 1e-9);
}

console.log("\n--- Tied heads a checkpoint stores twice ---");
{
  // Qwen3-0.6B and 1.7B tie the output head to the embedding but ship
  // lm_head.weight anyway. The Hub counts both copies; vLLM skips the second.
  const fixture = (dir: string, n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${dir}/${n}.json`, import.meta.url), "utf8"));
  const loaded = (log: string) => parseVllmLog(readFileSync(new URL(`./fixtures/vllm/${log}.txt`, import.meta.url), "utf8")).weightsGiB!;
  const table = (a: ModelArch) => a.vocabSize! * a.hiddenSize;
  // The Hub's totals (api/models, 2026-10-17), and the GiB they used to give.
  const pins: [string, string, string, number][] = [
    ["Qwen3-0.6B", "Qwen_Qwen3-0.6B", "qwen3-0.6b", 1.4],
    ["Qwen3-1.7B", "Qwen_Qwen3-1.7B", "1016-qwen3-1.7b", 3.78],
  ];
  for (const [name, n, log, was] of pins) {
    const hub = fixture("configs-audit/api", n).safetensors.total as number;
    const a = archFromConfig(fixture("configs-audit", n), hub)!;
    check(`${name}: the Hub's ${hub.toLocaleString("en")} less one ${a.vocabSize!.toLocaleString("en")} × ${a.hiddenSize} table`, a.numParams === hub - table(a), a.numParams.toLocaleString("en"));
    const ours = weightsBytes(a, "bf16") / GiB;
    check(`${name}: within 0.02 GiB of the ${loaded(log)} vLLM loaded, not ${was}`, Math.abs(ours - loaded(log)) <= 0.02 && Math.abs(hub * 2 / GiB - was) < 0.01, `${ours.toFixed(3)} GiB`);
    check(`${name}: a count already without the copy stays as it is`, archFromConfig(fixture("configs-audit", n), a.numParams)!.numParams === a.numParams);
    check(`${name}: an untied config keeps the Hub's count`, archFromConfig({ ...fixture("configs-audit", n), tie_word_embeddings: false }, hub)!.numParams === hub);
  }
  const q4 = fixture("repos", "Qwen_Qwen3-4B");
  check("Qwen3-4B stores its tied head once: the Hub's count stands", archFromConfig(q4.config, q4.numParams)!.numParams === q4.numParams);
  const granite = runs.find((x) => x.tag === "granite-1b-a400m")!;
  check("a tied MoE is not counted from its config: its count stands", archFromConfig(granite.config, granite.params)!.numParams === granite.params);
  // The signal against the tensor names, in every snapshot that has them: a stored
  // tied head is exactly a tied config whose checkpoint names lm_head.weight.
  const dir = new URL("./fixtures/repos/", import.meta.url);
  const seen: string[] = [];
  let agree = true;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    if (!r.tensors || !r.numParams || !r.config) continue;
    const a = archFromConfig(r.config, r.numParams);
    if (!a) continue;
    const named = !!a.tieEmbeddings && Object.keys(r.tensors.templates).some((t) => /(^|\.)lm_head\.weight$/.test(t));
    if ((storedTiedHead(a, r.config, r.numParams) > 0) !== named) agree = false;
    if (named) seen.push(r.id);
  }
  check("the counts agree with the tensor names in every repo snapshot", agree && seen.join() === "Qwen/Qwen3-0.6B", seen.join());

  // Through resolveModel, as the page reads them (the Hub's answers in fixtures/configs-audit).
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    const name = (id: string) => id.replace("/", "_");
    const api = /\/api\/models\/([^?]+)/.exec(url);
    const raw = /huggingface\.co\/([^/]+\/[^/]+)\/resolve\/main\/config\.json$/.exec(url);
    try {
      if (api) return new Response(readFileSync(new URL(`./fixtures/configs-audit/api/${name(api[1])}.json`, import.meta.url), "utf8"));
      if (raw) return new Response(readFileSync(new URL(`./fixtures/configs-audit/${name(raw[1])}.json`, import.meta.url), "utf8"));
    } catch {
      // not in the fixtures
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  try {
    const q06 = await resolveModel("Qwen/Qwen3-0.6B");
    const q17 = await resolveModel("Qwen/Qwen3-1.7B");
    check("the page: Qwen3-0.6B at 596.0M, Qwen3-1.7B at 1.72B", q06.numParams === 596_049_920 && q17.numParams === 1_720_574_976, `${q06.numParams} ${q17.numParams}`);
    // Its FP8 release keeps both 16-bit copies beside 440M FP8 weights: 1.06 GB of files.
    const fp8 = await resolveModel("Qwen/Qwen3-0.6B-FP8");
    const files = 1_062_975_744, copy = 2 * 151_936 * 1024;
    check("Qwen3-0.6B-FP8: sized by its files less the stored copy, 0.70 GiB not 0.99",
      fp8.weightDtype === "fp8" && weightsBytes(fp8.arch!, "fp8") === files - copy && fp8.numParams === 751_659_264 - copy / 2,
      `${fp8.weightDtype} ${(weightsBytes(fp8.arch!, "fp8") / GiB).toFixed(3)} GiB, ${fp8.numParams}`);
  } finally {
    globalThis.fetch = real;
  }
}

console.log("\n--- release review: what the phase-3b review found ---");
{
  const cfgOf = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/configs-audit/${n}.json`, import.meta.url), "utf8"));
  // A lookup table comes off what a step reads at the rate weightsBytes counted it:
  // at 2 bytes, Qwen3.8-Flash-Next's INT4 n-gram table (51.2B) outweighed every
  // weight it has, so a step read the whole table.
  const q38 = archFromConfig(cfgOf("Qwen_Qwen3.8-Flash-Next"), 180e9)!;
  const all = weightsBytes(q38, "int4");
  const one = weightBytesRead(q38, "int4", 1);
  check("Qwen3.8-Flash-Next INT4: one token reads under a fifth of its weights", one > 0 && one < 0.2 * all, `${(one / 1e9).toFixed(1)} of ${(all / 1e9).toFixed(1)} GB`);
  const e4b = archFromConfig(cfgOf("google_gemma-4-E4B-it"), 8e9)!;
  check("Gemma 4 E4B FP8: everything but its per-layer embeddings, at 1 byte each", weightBytesRead(e4b, "fp8", 1) === weightsBytes(e4b, "fp8") - e4b.lookupParams!,
    `${(weightBytesRead(e4b, "fp8", 1) / 1e9).toFixed(2)} GB`);
  // The bundled multimodal presets carry the encoder their configs give, so the
  // static pages size Gemma 3 as the live page does.
  const g27 = JSON.parse(readFileSync(new URL("./fixtures/configs/unsloth_gemma-3-27b-it.json", import.meta.url), "utf8"));
  const preset = KNOWN_MODELS.find((m) => m.id === "gemma-3-27b")!;
  check("Gemma 3 27B's preset has the encoder its config gives", JSON.stringify(preset.vision) === JSON.stringify(visionEncoder(g27)), JSON.stringify(preset.vision));
  // Mixtral and gpt-oss name their expert width intermediate_size: the fused-MoE
  // workspace counts for them too.
  const mix = KNOWN_MODELS.find((m) => m.id === "mixtral-8x7b")!;
  const plain = overheadPerGpu({ ...mix, numExperts: undefined }, vllmBatch(80, "H100 SXM 80GB"), 1).activationGiB;
  check("Mixtral 8x7B's profile holds the fused-MoE workspace", overheadPerGpu(mix, vllmBatch(80, "H100 SXM 80GB"), 1).activationGiB > plain);
}

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
