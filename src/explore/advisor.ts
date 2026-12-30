// The advisor's tools: page functions the viewer's Claude calls, so every memory
// figure in its answer comes from the sizing engine, not from the model's guess
// (docs/explore-artifact.md §4.4). Pure: scripts/test-explore.ts checks them.
import { calculate, type Dtype, type ModelArch } from "../lib/calc.ts";
import { batchFor, cardsFor, GPUS, GPU_CATEGORIES, usableGiB, type GpuCategory } from "../lib/gpus.ts";
import { formatParams } from "../lib/format.ts";
import { searchModels, type ExploreModel } from "./data.ts";
import type { SampleTool } from "./claude.ts";

/** What the page shows when the visitor asks: the model may be one they uploaded. */
export interface CurrentSetup {
  label: string;
  arch: ModelArch;
  weightDtype: Dtype;
  kvDtype: Dtype;
  contextLength: number;
  concurrency: number;
  gpuId: string;
}

const DTYPES: readonly Dtype[] = ["fp32", "fp16", "bf16", "fp8", "int8", "int4"];
const round = (n: number) => Math.round(n * 10) / 10;
const dtypeOr = (v: unknown, fallback: Dtype): Dtype => (DTYPES.includes(v as Dtype) ? (v as Dtype) : fallback);
const countOr = (v: unknown, fallback: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.min(Math.round(v), max) : fallback;

export interface CalculateInput {
  model?: string;
  weightDtype?: string;
  kvDtype?: string;
  contextLength?: number;
  concurrency?: number;
  gpu?: string;
}

export function toolCalculate(models: readonly ExploreModel[], current: CurrentSetup | null, input: CalculateInput) {
  const id = (input.model ?? "current").trim();
  const listed = id && id !== "current" ? models.find((m) => m.hfId.toLowerCase() === id.toLowerCase()) : undefined;
  if (id && id !== "current" && !listed) throw new Error(`Unknown model "${id}": use an hfId from find_models, or "current".`);
  if (!listed && !current) throw new Error('No model is on the page: pass an hfId from find_models.');
  const arch = listed ? listed.arch : current!.arch;
  const label = listed ? listed.name : current!.label;
  const weightDtype = dtypeOr(input.weightDtype, listed ? listed.weightDtype ?? "bf16" : current!.weightDtype);
  const kvDtype = dtypeOr(input.kvDtype, listed ? listed.kvDtype ?? "fp16" : current!.kvDtype);
  const contextLength = countOr(input.contextLength, listed ? 8192 : current!.contextLength, arch.maxContext ?? 10_000_000);
  const concurrency = countOr(input.concurrency, listed ? 1 : current!.concurrency, 100_000);
  const setup = { arch, weightDtype, kvDtype, contextLength, concurrency };
  const g = input.gpu ? GPUS.find((x) => x.id === input.gpu || x.name.toLowerCase() === String(input.gpu).toLowerCase()) : undefined;
  if (input.gpu && !g) throw new Error(`Unknown GPU "${input.gpu}": use an id from list_gpus.`);
  // On a named card the engine profiles that card's batch, as the page does once one is picked.
  const r = calculate({ ...setup, batch: g ? batchFor(g) : undefined });
  const out: Record<string, unknown> = {
    model: label,
    parameters: formatParams(arch.numParams),
    ...(arch.activeParams ? { activeParameters: formatParams(arch.activeParams) } : {}),
    weightDtype,
    kvDtype,
    contextLength,
    concurrency,
    ...(arch.maxContext ? { modelMaxContext: arch.maxContext } : {}),
    weightsGiB: round(r.weightsGiB),
    kvCacheGiB: round(r.kvCacheGiB),
    overheadGiB: round(r.activationsGiB + r.runtimeGiB),
    totalGiB: round(r.totalGiB),
  };
  if (g) {
    const n = cardsFor(setup, g);
    out.onGpu = {
      gpu: g.name,
      usableGiBPerCard: round(usableGiB(g)),
      cardsNeeded: n,
      verdict: n === null ? "does not fit on any number of these cards" : n === 1 ? "fits on one card" : `needs ${n} cards`,
    };
  }
  out.smallestSingleCardFits = GPUS.filter((g) => cardsFor(setup, g) === 1)
    .sort((a, b) => a.vramGiB - b.vramGiB)
    .slice(0, 5)
    .map((g) => `${g.name} (${g.vramGiB} GB)`);
  return out;
}

export function toolListGpus(input: { category?: string }) {
  const cat = GPU_CATEGORIES.includes(input.category as GpuCategory) ? (input.category as GpuCategory) : undefined;
  return GPUS.filter((g) => !cat || g.category === cat).map((g) => ({
    id: g.id,
    name: g.name,
    vramGB: g.vramGiB,
    category: g.category,
    vendor: g.vendor,
  }));
}

export function toolFindModels(models: readonly ExploreModel[], input: { query?: string }) {
  return searchModels(models, String(input.query ?? ""), 10).map((m) => ({
    hfId: m.hfId,
    name: m.name,
    family: m.family,
    parameters: formatParams(m.arch.numParams),
    ...(m.isMoE && m.arch.activeParams ? { activeParameters: formatParams(m.arch.activeParams) } : {}),
    nativeWeights: m.weightDtype ?? "bf16",
    maxContext: m.arch.maxContext,
  }));
}

/** What the advisor is told with every question: it remembers nothing between calls. */
export function advisorPrompt(question: string, current: CurrentSetup | null): string {
  const page = current
    ? `The page shows ${current.label}: weights ${current.weightDtype}, KV cache ${current.kvDtype}, ` +
      `${current.contextLength} tokens of context, ${current.concurrency} concurrent users` +
      (current.gpuId ? `, GPU ${GPUS.find((g) => g.id === current.gpuId)?.name ?? current.gpuId}.` : ", no GPU chosen.")
    : "No model is chosen on the page yet.";
  return [
    "You are the sizing advisor inside LLMScale, an LLM VRAM calculator open on the viewer's screen.",
    "Rules:",
    "- Take every memory figure from the calculate tool. Never estimate VRAM, KV cache or GPU counts yourself.",
    '- Models: only hfIds that find_models returns, or "current" for the model on the page. GPUs: ids from list_gpus.',
    "- Recommend one concrete setup: model, weight precision, KV cache precision, context, GPU and how many. Add one or two alternatives only when they change the decision (cheaper card, smaller model, lower precision).",
    "- Say briefly what a lower precision costs in quality when you suggest one.",
    "- Answer in plain text with no Markdown symbols: short paragraphs or lines starting with '- '. Under 200 words.",
    "- If the question is not about running an LLM on hardware, say in one sentence what you can help with.",
    "",
    page,
    "",
    `Question: ${question}`,
  ].join("\n");
}

export function advisorTools(models: readonly ExploreModel[], current: () => CurrentSetup | null, onCall?: (line: string) => void): SampleTool[] {
  const dtypes = { type: "string", enum: DTYPES };
  return [
    {
      name: "find_models",
      description: "Search the models this page can size, by name, family or size (e.g. 'qwen3 32b', 'llama', 'moe 30b'). Returns hfIds to pass to calculate.",
      inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      execute: (input) => {
        onCall?.(`find_models "${input?.query ?? ""}"`);
        return toolFindModels(models, input ?? {});
      },
    },
    {
      name: "list_gpus",
      description: `List the GPUs and devices this page knows, optionally by category (${GPU_CATEGORIES.join(", ")}).`,
      inputSchema: { type: "object", properties: { category: { type: "string", enum: GPU_CATEGORIES } } },
      execute: (input) => {
        onCall?.(`list_gpus${input?.category ? " " + input.category : ""}`);
        return toolListGpus(input ?? {});
      },
    },
    {
      name: "calculate",
      description:
        "Size a deployment with the LLMScale engine (vLLM's memory model): weights, KV cache, overhead and total GiB; with a gpu, how many of that card it needs; and the smallest single cards it fits on.",
      inputSchema: {
        type: "object",
        properties: {
          model: { type: "string", description: 'An hfId from find_models, or "current".' },
          weightDtype: dtypes,
          kvDtype: dtypes,
          contextLength: { type: "integer", minimum: 1 },
          concurrency: { type: "integer", minimum: 1, description: "Concurrent requests, each at the full context." },
          gpu: { type: "string", description: "A GPU id from list_gpus." },
        },
        required: ["model"],
      },
      execute: (input) => {
        const i = (input ?? {}) as CalculateInput;
        onCall?.(`calculate ${i.model ?? "current"} · ${i.weightDtype ?? "-"} · ${i.contextLength ?? "-"} ctx · ${i.concurrency ?? "-"} users${i.gpu ? " · " + i.gpu : ""}`);
        return toolCalculate(models, current(), i);
      },
    },
  ];
}
