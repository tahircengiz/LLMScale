// What the resolver picks for a repo from its name, its files and its base model
// (code audit 2026-12-24, O4, O5, O6 and D8). Run: node scripts/test-resolve.ts
//
// The real repos replay the Hub's answers from scripts/fixtures/configs-regression/
// (scripts/hub-replay.ts); the small variations are made up here.

import { BYTES_PER_GIB, weightsBytes, type Dtype } from "../src/lib/calc.ts";
import { resolveModel } from "../src/lib/hf.ts";
import { hubFile, replayHub } from "./hub-replay.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}
const gib = (b: number) => b / BYTES_PER_GIB;

const restore = replayHub(new URL("./fixtures/configs-regression/", import.meta.url));
/** Answers a few made-up repos; every other URL still replays the fixtures. */
const replay = globalThis.fetch;
const made: Record<string, unknown> = {};
globalThis.fetch = (async (input: string | URL | Request) => {
  const name = hubFile(input instanceof Request ? input.url : String(input));
  return name && name in made ? new Response(JSON.stringify(made[name])) : replay(input);
}) as typeof fetch;

const llama = {
  architectures: ["LlamaForCausalLM"], model_type: "llama", num_hidden_layers: 16, hidden_size: 2048,
  num_attention_heads: 16, num_key_value_heads: 4, intermediate_size: 8192, vocab_size: 32000,
};
const sized = async (id: string) => {
  const r = await resolveModel(id);
  return { r, wd: r.weightDtype, w: r.arch && r.weightDtype ? gib(weightsBytes(r.arch, r.weightDtype)) : NaN };
};

try {
  console.log("--- a GGUF repo's name says its quant (O4) ---");
  const sage = await sized("InternScience/Sage-A1.5-Q8_0-GGUF");
  // Sage-A1.5-Q8_0.gguf is 37,802,150,112 bytes, 35.2 GiB; read as INT4 it was 18.5.
  check("Sage-A1.5-Q8_0-GGUF is 8-bit", sage.wd === "int8", String(sage.wd));
  check("…within 10% of its 35.2 GiB file", Math.abs(sage.w / gib(37_802_150_112) - 1) < 0.1, `${sage.w.toFixed(1)} GiB`);
  const names: [string, Dtype][] = [
    ["x/Foo-7B-F16-GGUF", "fp16"], ["x/Foo-7B-GGUF-F16", "fp16"], ["x/Foo-7B-BF16-GGUF", "bf16"], ["x/Foo-7B-f32-gguf", "fp32"],
    ["x/Foo-7B-Q8_0-GGUF", "int8"], ["x/Foo-7B-Q6_K-GGUF", "int8"], ["x/Foo-7B-Q5_K_M-GGUF", "int8"],
    ["x/Foo-7B-Q4_K_M-GGUF", "int4"], ["x/Foo-7B-IQ3_XXS-GGUF", "int4"], ["x/Foo-7B-Q2_K-GGUF", "int4"],
    // No quant in the name, or several: a 4-bit file is the usual pick, as before.
    ["x/Foo-7B-GGUF", "int4"], ["x/Foo-7B-Q4_K_M-Q8_0-GGUF", "int4"], ["x/Foo-7B-Q8_0-MXFP4-GGUF", "int4"],
    // A model name that only looks like a quant.
    ["x/Qwen8-7B-GGUF", "int4"], ["x/Foo-7B-Q4_K_M", "int4"], ["x/Foo-7B-Q8_0", "int8"],
  ];
  for (const [id, want] of names) {
    made[`${id.replace("/", "--")}.config.json`] = llama;
    const { wd } = await sized(id);
    check(`${id} → ${want}`, wd === want, String(wd));
  }

  console.log("\n--- a LoRA adapter is sized as its base model (O5) ---");
  const lora = await sized("dymoo/Qwen4-35B-A3B-Pi-Hermes-Concise-LoRA");
  const base = await sized("Qwen/Qwen4-35B-A3B");
  check("the adapter's weights are the base model's", lora.w === base.w && lora.w > 60, `${lora.w.toFixed(2)} GiB, base ${base.w.toFixed(2)}`);
  check("…and so is its parameter count", lora.r.numParams === base.r.numParams, String(lora.r.numParams));
  check("…it keeps its own id and says where the shape came from", lora.r.hfId.startsWith("dymoo/") && lora.r.source === "base" && lora.r.warningKey === "archFromBase");
  // Tagged peft, with adapter files, but its GGUF holds the merged model.
  const merged = await sized("don0ox1/Qwen3-8B-Roleplay-CN-v7");
  check("a merged model tagged peft keeps its own count", merged.r.numParams === 8_190_735_360, String(merged.r.numParams));
  // An adapter on a quantized base takes the base's files; one that names itself, or a loop, ends.
  const adapter = (b: string) => ({ tags: ["peft"], cardData: { base_model: b }, safetensors: { total: 5e7, parameters: { F32: 5e7 } }, siblings: [{ rfilename: "adapter_config.json", size: 900 }, { rfilename: "adapter_model.safetensors", size: 2e8 }] });
  made["x--on-awq-lora.api.json"] = adapter("Qwen/Qwen2.5-7B-Instruct-AWQ");
  const onAwq = await sized("x/on-awq-lora");
  const awq = await sized("Qwen/Qwen2.5-7B-Instruct-AWQ");
  check("an adapter on an AWQ base loads the AWQ files", onAwq.wd === "int4" && onAwq.w === awq.w, `${onAwq.w.toFixed(2)} GiB, base ${awq.w.toFixed(2)}`);
  made["x--loop-a.api.json"] = adapter("x/loop-b");
  made["x--loop-b.api.json"] = adapter("x/loop-a");
  check("adapters that name each other end with no architecture", (await resolveModel("x/loop-a")).arch === null);
  made["x--lost-lora-7b.api.json"] = adapter("x/gone");
  const lost = await resolveModel("x/lost-lora-7b");
  check("an adapter whose base cannot be read is not 50M parameters", lost.arch === null && lost.numParams === 7e9, String(lost.numParams));

  console.log("\n--- float32 checkpoints load in 16 bits (O6) ---");
  const olmo = await sized("allenai/OLMo-2-0425-1B");
  check("OLMo-2-0425-1B → BF16, 2.77 GiB", olmo.wd === "bf16" && olmo.w.toFixed(2) === "2.77", `${olmo.wd}, ${olmo.w.toFixed(2)} GiB`);
  const cases: [string, object, Dtype][] = [
    ["a generator in float32", { torch_dtype: "float32" }, "bf16"],
    ["Transformers v5's dtype key", { dtype: "float32" }, "bf16"],
    ["…read for 16-bit too", { dtype: "float16" }, "fp16"],
    ["a pooling model in float32", { architectures: ["LlamaModel"], torch_dtype: "float32" }, "fp16"],
    ["a classifier in float32", { architectures: ["LlamaForSequenceClassification"], dtype: "float32" }, "fp16"],
    ["Gemma 3 cannot run in FP16", { architectures: ["Gemma3TextModel"], model_type: "gemma3_text", dtype: "float32" }, "bf16"],
  ];
  for (const [what, over, want] of cases) {
    made["x--Foo-1B.config.json"] = { ...llama, ...over };
    const { wd } = await sized("x/Foo-1B");
    check(`${what} → ${want}`, wd === want, String(wd));
  }
  made["x--Foo-1B.config.json"] = llama;
  made["x--Foo-1B.api.json"] = { safetensors: { total: 1e9, parameters: { F32: 1e9 } } };
  check("no dtype in the config, F32 tensors → bf16", (await sized("x/Foo-1B")).wd === "bf16");
  made["x--Foo-1B.config.json"] = { ...llama, dtype: "float32" };
  made["x--Foo-1B.api.json"] = { siblings: [{ rfilename: "modules.json" }] };
  check("a Sentence Transformers repo on a ForCausalLM class is pooling → fp16", (await sized("x/Foo-1B")).wd === "fp16");

  console.log("\n--- a parameter count read from the PyTorch weights (D8) ---");
  const bge = await sized("BAAI/bge-m3");
  // pytorch_model.bin: 2,271,145,830 bytes of float32; the model card says 568M.
  check("bge-m3 keeps its 24 layers", bge.r.source === "config" && bge.r.arch?.numLayers === 24, `${bge.r.source}, ${bge.r.arch?.numLayers} layers`);
  check("…at 568M parameters", Math.round(bge.r.numParams / 1e6) === 568, String(bge.r.numParams));
  made["x--nameless.config.json"] = llama;
  made["x--nameless.api.json"] = { siblings: [{ rfilename: "pytorch_model.bin", size: 4e9 }] };
  check("files of an unknown precision are not counted", (await resolveModel("x/nameless")).arch === null);
} finally {
  restore();
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
