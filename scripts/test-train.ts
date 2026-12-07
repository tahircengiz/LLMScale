// Unit test for the fine-tuning memory model. Run: node scripts/test-train.ts
import { readFileSync } from "node:fs";
import { estimateTraining, loraParams, type TrainInput } from "../src/lib/train.ts";
import type { ModelArch } from "../src/lib/calc.ts";
import { DICTS } from "../src/locales/index.ts";
import { ENABLED_LANGS } from "../src/lib/langs.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const llama8b: ModelArch = { numParams: 8.03e9, numLayers: 32, hiddenSize: 4096, numAttentionHeads: 32, numKeyValueHeads: 8, headDim: 128, maxContext: 131072 };

const base = (over: Partial<TrainInput> = {}): TrainInput => ({
  arch: llama8b, mode: "full", batchSize: 1, seqLength: 2048,
  gradientCheckpointing: true, loraRank: 16, loraTarget: "attn", overheadGiB: 1, ...over,
});

console.log("--- full fine-tune matches the 16 bytes/param rule ---");
const full = estimateTraining(base());
const perParam = ((full.baseWeightsGiB + full.gradientsGiB + full.optimizerGiB) * 1024 ** 3) / 8.03e9;
check("weights + grads + optimizer is 16 bytes/param", Math.abs(perParam - 16) < 0.01, perParam.toFixed(2));
// The well-known consequence: an 8B you can serve on one 24 GB card needs >100 GB to train.
check("8B full fine-tune is 115-135 GiB", full.totalGiB > 115 && full.totalGiB < 135, full.totalGiB.toFixed(1));
check("optimizer is the biggest single term", full.optimizerGiB > full.baseWeightsGiB && full.optimizerGiB > full.activationsGiB);

console.log("\n--- LoRA and QLoRA land where they do in practice ---");
const lora = estimateTraining(base({ mode: "lora" }));
const qlora = estimateTraining(base({ mode: "qlora" }));
check("LoRA 8B fits a 24 GB card", lora.totalGiB < 22, lora.totalGiB.toFixed(1));
check("QLoRA 8B fits comfortably in 24 GB", qlora.totalGiB < 8, qlora.totalGiB.toFixed(1));
check("QLoRA base is ~4x lighter than LoRA base", lora.baseWeightsGiB / qlora.baseWeightsGiB > 3.4);
check("LoRA cuts optimizer state by orders of magnitude", full.optimizerGiB / lora.optimizerGiB > 100, (full.optimizerGiB / lora.optimizerGiB).toFixed(0));

console.log("\n--- adapters are a fraction of a percent ---");
const attnParams = loraParams(llama8b, 16, "attn");
const allParams = loraParams(llama8b, 16, "all");
check("r=16 on attention is 0.05-0.5% of the model", attnParams / 8.03e9 > 0.0005 && attnParams / 8.03e9 < 0.005, `${((attnParams / 8.03e9) * 100).toFixed(2)}%`);
check("targeting every linear adds more", allParams > attnParams * 2);
check("rank scales the adapter linearly", Math.abs(loraParams(llama8b, 32, "attn") / attnParams - 2) < 0.01);

console.log("\n--- activations behave ---");
const noCkpt = estimateTraining(base({ gradientCheckpointing: false }));
check("checkpointing cuts activations by ~17x", noCkpt.activationsGiB / full.activationsGiB > 16, (noCkpt.activationsGiB / full.activationsGiB).toFixed(1));
check("activations scale with batch", estimateTraining(base({ batchSize: 4 })).activationsGiB > full.activationsGiB * 3.9);
check("activations scale with sequence length", estimateTraining(base({ seqLength: 4096 })).activationsGiB > full.activationsGiB * 1.9);
// A frozen base does not make the backward pass cheaper — the common surprise.
check("LoRA does not reduce activation memory", Math.abs(lora.activationsGiB - full.activationsGiB) < 1e-9);

console.log("\n--- against a published result ---");
// QLoRA (Dettmers et al. 2023) fine-tunes a 65B model on ONE 48 GiB card (e.g.
// RTX A6000: 47.53 GiB visible, ~45.15 GiB usable at 95%), with r=64 adapters on
// every linear layer, gradient checkpointing and paged 32-bit Adam. Including the
// trainable bf16 adapter weights (~1.49 GiB), the total still fits under 45.2 GiB.
const llama65b: ModelArch = { numParams: 65e9, numLayers: 80, hiddenSize: 8192, intermediateSize: 22016, numAttentionHeads: 64, numKeyValueHeads: 64, headDim: 128 };
const qlora65 = estimateTraining({
  arch: llama65b, mode: "qlora", batchSize: 1, seqLength: 512,
  gradientCheckpointing: true, loraRank: 64, loraTarget: "all", overheadGiB: 1,
});
check("QLoRA 65B fits one 48 GiB card", qlora65.totalGiB < 45.2, `${qlora65.totalGiB.toFixed(2)} GiB`);
// ...but only just: a model that said it fits with room to spare would be wrong too.
check("QLoRA 65B is not implausibly cheap", qlora65.totalGiB > 35, `${qlora65.totalGiB.toFixed(1)} GiB`);
// The same model in bf16 cannot be full fine-tuned on anything reasonable.
const full65 = estimateTraining({ ...{ arch: llama65b, mode: "full" as const, batchSize: 1, seqLength: 512, gradientCheckpointing: true, loraRank: 64, loraTarget: "all" as const, overheadGiB: 1 } });
check("full 65B needs ~1 TB", full65.totalGiB > 900 && full65.totalGiB < 1100, `${full65.totalGiB.toFixed(0)} GiB`);

console.log("\n--- the FFN width comes from the config, not a guess ---");
const guessed = loraParams({ ...llama65b, intermediateSize: undefined }, 64, "all");
const real = loraParams(llama65b, 64, "all");
check("a missing FFN width falls back", guessed > 0);
check("the real width changes the adapter materially", Math.abs(guessed - real) / real > 0.1, `${((guessed - real) / real * 100).toFixed(0)}%`);

console.log("\n--- parts add up ---");
const sum = full.baseWeightsGiB + full.gradientsGiB + full.optimizerGiB + full.activationsGiB + full.overheadGiB;
check("breakdown sums to the total", Math.abs(sum - full.totalGiB) < 1e-9);
check("full fine-tune trains every parameter", full.trainableParams === 8.03e9);

console.log("\n--- what the page says about the budget ---");
// The fit list budgets DRIVER_RESERVE of each card: what a training job keeps
// after the CUDA context and the driver. Training does not run through vLLM, and
// vLLM's own share is another number (VLLM_UTIL) — the page once called its 95%
// "as vLLM does", beside an llms.txt giving vLLM's default as 92%.
const trainPage = readFileSync(new URL("../src/pages/TrainPage.tsx", import.meta.url), "utf8");
check("the fit list does not borrow the serving pages' vLLM hint", !trainPage.includes('t("gpu.usableHint"'));
check("…it has its own", trainPage.includes('t("train.usableHint", { p: Math.round(DRIVER_RESERVE * 100) })'));
for (const lang of ENABLED_LANGS) {
  const hint = DICTS[lang]["train.usableHint"] ?? "";
  check(`…which gives the share without calling it vLLM's (${lang})`, hint.includes("{p}") && !hint.includes("vLLM"), hint);
}

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
