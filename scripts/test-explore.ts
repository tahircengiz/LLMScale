// The Claude artifact's own logic (docs/explore-artifact.md), with no network.
// Run: node scripts/test-explore.ts
//
// S3: a model sized from the files a visitor drops in (src/explore/upload.ts) against
// the site's reading of the same repository, rebuilt here from the saved Hub answers
// in scripts/fixtures/repos without the calls resolveModel makes on top of them.
import { readdirSync, readFileSync } from "node:fs";
import { countParams, detectWeightDtype, storedTiedHead, unpackedParams, weightFileBytes, archFromConfig } from "../src/lib/hf.ts";
import { kvBytesPerToken, weightsBytes, type Dtype, type ModelArch } from "../src/lib/calc.ts";
import { textConfig } from "../src/lib/layers.ts";
import { resolveUpload } from "../src/explore/upload.ts";
import { calculate } from "../src/lib/calc.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import { EXPLORE_DATA } from "../src/explore/models.data.ts";
import { searchModels } from "../src/explore/data.ts";
import { FAMILIES } from "./explore/models.ts";
import { advisorPrompt, advisorTools, toolCalculate, toolFindModels, toolListGpus, type CurrentSetup } from "../src/explore/advisor.ts";
import { batchFor, cardsFor, GPUS } from "../src/lib/gpus.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}
const pct = (a: number, b: number) => `${(((a - b) / b) * 100).toFixed(2)}%`;
const within = (a: number, b: number, tol: number) => Math.abs(a - b) / b <= tol;

interface Repo {
  id: string;
  config?: any;
  numParams?: number;
  dtypeParams?: Record<string, number>;
  files?: { name: string; size?: number }[];
}
const dir = new URL("./fixtures/repos/", import.meta.url);
const repos: Repo[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")))
  .filter((r: Repo) => r.config && r.numParams);

/** The site's architecture for a repository, from its saved Hub answer: the Hub's count,
 *  the dtype it detects, and a quantized checkpoint sized by its files (hf.ts,
 *  resolveModel and sizeShipped). A packed 4-bit count is unpacked from the stored
 *  elements, where the site would first ask the base model. */
function site(r: Repo): { arch: ModelArch; dtype: Dtype } {
  const paramDtype = r.dtypeParams ? Object.entries(r.dtypeParams).sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
  const dtype = detectWeightDtype(r.id, r.config, paramDtype) ?? "bf16";
  const arch = archFromConfig(r.config, r.numParams!)!;
  const c = textConfig(r.config);
  const files = weightFileBytes(r.files ?? []);
  if (files && (dtype === "int4" || dtype === "int8" || dtype === "fp8")) {
    const bytes = files - 2 * storedTiedHead(arch, c, r.numParams!);
    arch.shipped = { dtype, bytes };
    if (dtype === "int4" && bytes / arch.numParams > 0.8) {
      const unpacked = unpackedParams(r.dtypeParams);
      if (unpacked && unpacked > arch.numParams) {
        arch.numParams = unpacked;
        countParams(arch, c);
      }
    }
  }
  return { arch, dtype };
}

console.log(`--- S3: config.json alone (${repos.length} repositories) ---`);
{
  let kvSame = 0;
  let fromConfig = 0;
  for (const r of repos) {
    const ref = site(r);
    const up = resolveUpload({ config: JSON.stringify(r.config), name: r.id });
    // A config that counts no parameters, under a name with no size in it, asks the
    // visitor for a count; the cache does not depend on it.
    if (!up.ok) check(`${r.id}: only a count is missing`, up.error === "params", up.error);
    const typed = up.ok ? up : resolveUpload({ config: JSON.stringify(r.config), name: r.id, params: r.numParams });
    if (!typed.ok) continue;
    const kv = kvBytesPerToken(typed.arch, "fp16") === kvBytesPerToken(ref.arch, "fp16");
    if (kv) kvSame++;
    check(`${r.id}: KV per token as the site`, kv);
    if (!up.ok || up.paramSource !== "config") continue;
    fromConfig++;
    // A quantized checkpoint is sized by its files on the site; with no index here
    // the estimate stands in, so only the precision the files are at is compared.
    if (ref.arch.shipped) continue;
    const a = weightsBytes(up.arch, ref.dtype);
    const b = weightsBytes(ref.arch, ref.dtype);
    check(`${r.id}: weights counted from config within 2%`, within(a, b, 0.02), pct(a, b));
  }
  console.log(`    KV the same in ${kvSame}, parameters counted from config in ${fromConfig}`);
}

console.log("--- S3: config.json and the safetensors index ---");
{
  for (const r of repos) {
    const ref = site(r);
    const files = weightFileBytes(r.files ?? []);
    if (!files) continue;
    const index = JSON.stringify({ metadata: { total_size: files }, weight_map: {} });
    const up = resolveUpload({ config: JSON.stringify(r.config), index, name: r.id });
    if (!up.ok) {
      check(`${r.id}: an index gives a count or the files' size`, up.error === "params", up.error);
      continue;
    }
    check(`${r.id}: KV per token as the site`, kvBytesPerToken(up.arch, "fp16") === kvBytesPerToken(ref.arch, "fp16"));
    const a = weightsBytes(up.arch, ref.dtype);
    const b = weightsBytes(ref.arch, ref.dtype);
    check(`${r.id}: weights within 2% (${up.paramSource})`, within(a, b, 0.02), pct(a, b));
  }
}

console.log("--- upload: sources and errors ---");
{
  const llama = repos.find((r) => r.id === "unsloth/Llama-3.1-8B-Instruct")!;
  const cfg = JSON.stringify(llama.config);
  const manual = resolveUpload({ config: cfg, params: 9e9 });
  check("a typed count wins", manual.ok && manual.paramSource === "manual" && manual.arch.numParams === 9e9);
  const counted = resolveUpload({ config: cfg });
  check("a dense config counts itself", counted.ok && counted.paramSource === "config");
  check("not JSON", (resolveUpload({ config: "{ nope" }) as { error?: string }).error === "config-json");
  check("no layers", (resolveUpload({ config: '{"model_type":"x"}' }) as { error?: string }).error === "config-arch");
  check("a broken index", (resolveUpload({ config: cfg, index: "[" }) as { error?: string }).error === "index-json");
  const moe = repos.find((r) => r.id === "Qwen/Qwen3-Coder-30B-A3B-Instruct")!;
  const bare = resolveUpload({ config: JSON.stringify(moe.config) });
  check("a MoE config alone asks for a count", !bare.ok && bare.error === "params");
  const named = resolveUpload({ config: JSON.stringify(moe.config), name: moe.id });
  check("its name gives one", named.ok && named.paramSource === "name" && named.arch.numParams === 30e9);
  check("and it is a MoE", named.ok && named.isMoE);
  const tied = repos.find((r) => r.id === "Qwen/Qwen3-0.6B")!;
  const tiedFiles = weightFileBytes(tied.files ?? [])!;
  const withIndex = resolveUpload({ config: JSON.stringify(tied.config), index: JSON.stringify({ metadata: { total_size: tiedFiles } }) });
  check("an index's count drops a stored tied head, as the site does", withIndex.ok && within(withIndex.arch.numParams, site(tied).arch.numParams, 0.01),
    withIndex.ok ? `${(withIndex.arch.numParams / 1e9).toFixed(3)}B vs ${(site(tied).arch.numParams / 1e9).toFixed(3)}B` : "");
  const stated = resolveUpload({ config: JSON.stringify(tied.config), index: JSON.stringify({ metadata: { total_size: 1, total_parameters: 751_632_384 } }) });
  check("total_parameters is read before total_size", stated.ok && stated.paramSource === "index" && within(stated.arch.numParams, site(tied).arch.numParams, 0.001));
}

console.log("--- S2: the bundled model list ---");
{
  const models = EXPLORE_DATA.models;
  const ids = models.map((m) => m.hfId);
  check("every hfId once", new Set(ids).size === ids.length);
  const missing = KNOWN_MODELS.filter((k) => !ids.includes(k.hfId)).map((k) => k.hfId);
  check("every catalog model is listed", missing.length === 0, missing.join(", "));
  const families = new Set(FAMILIES.map((f) => f.name));
  const stray = models.filter((m) => !families.has(m.family)).map((m) => `${m.hfId} (${m.family})`);
  check("every model in a listed family", stray.length === 0, stray.join(", "));
  check("every family has a model", FAMILIES.every((f) => models.some((m) => m.family === f.name)));
  const broken = models.filter((m) => m.arch.placeholder || !(m.arch.numParams > 0)).map((m) => m.hfId);
  check("no stand-in architecture", broken.length === 0, broken.join(", "));
  const labels = models.filter((m) => "displayName" in m.arch || "hfId" in m.arch).map((m) => m.hfId);
  check("no catalog labels inside an architecture", labels.length === 0, labels.join(", "));
  const unsized = models.filter((m) => {
    const r = calculate({ arch: m.arch, weightDtype: m.weightDtype ?? "bf16", kvDtype: m.kvDtype ?? "fp16", contextLength: 8192, concurrency: 1 });
    return !(Number.isFinite(r.totalGiB) && r.totalGiB > 0 && r.weightsGiB > 0 && r.kvCacheGiB > 0);
  }).map((m) => m.hfId);
  check("every model sizes to a positive total", unsized.length === 0, unsized.join(", "));
  check("the list says when it was made", /^\d{4}-\d{2}-\d{2}$/.test(EXPLORE_DATA.generated), EXPLORE_DATA.generated);
  check("search: an id's words find it first", searchModels(models, "Qwen3-14B")[0]?.hfId === "Qwen/Qwen3-14B");
  check("search: words in any order", searchModels(models, "70b llama").map((m) => m.hfId).sort().join() === "meta-llama/Llama-3.1-70B-Instruct,meta-llama/Llama-3.3-70B-Instruct");
  check("search: a family name", searchModels(models, "nemotron", 99).length === models.filter((m) => m.family === "Nemotron").length);
  check("search: nothing for nonsense", searchModels(models, "zzqx").length === 0);
}

console.log("--- S4: the advisor's tools quote the engine ---");
{
  const models = EXPLORE_DATA.models;
  const qwen = models.find((m) => m.hfId === "Qwen/Qwen3-32B")!;
  const setup = { arch: qwen.arch, weightDtype: "fp8" as Dtype, kvDtype: "fp8" as Dtype, contextLength: 32768, concurrency: 8 };
  const h100 = GPUS.find((g) => g.id === "h100-80")!;
  const want = calculate({ ...setup, batch: batchFor(h100) });
  const got = toolCalculate(models, null, { model: "qwen/qwen3-32b", weightDtype: "fp8", kvDtype: "fp8", contextLength: 32768, concurrency: 8, gpu: "h100-80" }) as any;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  check("calculate gives the engine's total", got.totalGiB === r1(want.totalGiB), `${got.totalGiB} vs ${r1(want.totalGiB)}`);
  check("and its weights and cache", got.weightsGiB === r1(want.weightsGiB) && got.kvCacheGiB === r1(want.kvCacheGiB));
  check("cards on a GPU as cardsFor counts them", got.onGpu?.cardsNeeded === cardsFor(setup, h100), JSON.stringify(got.onGpu));
  const current: CurrentSetup = { label: "Uploaded model", arch: qwen.arch, weightDtype: "bf16", kvDtype: "fp16", contextLength: 4096, concurrency: 2, gpuId: "" };
  const cur = toolCalculate(models, current, { model: "current" }) as any;
  check('"current" sizes the page\'s model with its settings', cur.model === "Uploaded model" && cur.contextLength === 4096 && cur.concurrency === 2 && cur.weightDtype === "bf16");
  const defaults = toolCalculate(models, null, { model: qwen.hfId, weightDtype: "fp7", contextLength: -3 }) as any;
  check("a bad precision or count falls back", defaults.weightDtype === (qwen.weightDtype ?? "bf16") && defaults.contextLength === 8192);
  const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };
  check("an unknown model is refused", throws(() => toolCalculate(models, current, { model: "acme/Nope-7B" })));
  check("an unknown GPU is refused", throws(() => toolCalculate(models, current, { model: "current", gpu: "rtx9999" })));
  check('"current" with no model on the page is refused', throws(() => toolCalculate(models, null, {})));
  check("list_gpus lists every GPU", toolListGpus({}).length === GPUS.length);
  check("list_gpus by category", toolListGpus({ category: "apple" }).every((g) => g.category === "apple") && toolListGpus({ category: "apple" }).length > 0);
  check("find_models returns listed ids", toolFindModels(models, { query: "qwen3 32b" }).some((m) => m.hfId === "Qwen/Qwen3-32B"));
  const tools = advisorTools(models, () => current);
  check("three tools with schemas", tools.map((t) => t.name).join() === "find_models,list_gpus,calculate" && tools.every((t) => t.inputSchema));
  const prompt = advisorPrompt("Two 4090s for a 70B?", { ...current, gpuId: "rtx4090-24" });
  check("the prompt carries the question and the page", prompt.includes("Two 4090s for a 70B?") && prompt.includes("Uploaded model") && prompt.includes("RTX 4090"));
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
