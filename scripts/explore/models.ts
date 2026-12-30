// The models the Claude artifact lists beside the site's catalog (src/lib/models.ts),
// edited by hand (docs/explore-artifact.md §3.2, K4). The rule: the big families'
// most used models, by the last 30 days' downloads in each family's own Hub
// organization; LLMs that generate text only; one entry per architecture (instruct
// over base, no quantized copies, since the calculator's precision covers those);
// the first six of a family. `node scripts/genExploreModels.ts --suggest` prints the
// current first six to compare against. Order within a family: downloads, highest first.

export interface Family {
  name: string;
  /** The family's Hub organization, for --suggest. */
  org: string;
  /** A word its LLMs' names carry, where the organization publishes other things too. */
  match?: RegExp;
}

export const FAMILIES: readonly Family[] = [
  { name: "Qwen", org: "Qwen" },
  { name: "Llama", org: "meta-llama" },
  { name: "Gemma", org: "google", match: /gemma/i },
  { name: "DeepSeek", org: "deepseek-ai" },
  { name: "Mistral", org: "mistralai" },
  { name: "gpt-oss", org: "openai", match: /gpt-oss/i },
  { name: "Phi", org: "microsoft", match: /phi/i },
  { name: "GLM", org: "zai-org", match: /glm/i },
  { name: "Kimi", org: "moonshotai", match: /kimi/i },
  { name: "Nemotron", org: "nvidia", match: /nemotron/i },
  { name: "Granite", org: "ibm-granite" },
  { name: "MiniMax", org: "MiniMaxAI", match: /minimax-m/i },
];

/** The catalog's family names where the artifact groups them differently. */
export const CATALOG_FAMILY: Readonly<Record<string, string>> = { OpenAI: "gpt-oss" };

/** Hub ids, beyond the catalog, with their family. Downloads as of 2026-12-20. */
export const EXTRA_MODELS: readonly { hfId: string; family: string }[] = [
  { hfId: "Qwen/Qwen3-4B-Instruct-2507", family: "Qwen" },
  { hfId: "Qwen/Qwen3-14B", family: "Qwen" },
  { hfId: "Qwen/Qwen3-0.6B", family: "Qwen" },
  { hfId: "meta-llama/Meta-Llama-3-8B-Instruct", family: "Llama" },
  { hfId: "google/gemma-4-E4B-it", family: "Gemma" },
  { hfId: "google/gemma-4-E2B-it", family: "Gemma" },
  { hfId: "deepseek-ai/DeepSeek-V3.2", family: "DeepSeek" },
  { hfId: "deepseek-ai/DeepSeek-R1", family: "DeepSeek" },
  { hfId: "deepseek-ai/DeepSeek-V4-Flash-0731", family: "DeepSeek" },
  { hfId: "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B", family: "DeepSeek" },
  { hfId: "mistralai/Mistral-Large-4-1T-A52B", family: "Mistral" },
  { hfId: "mistralai/Ministral-3-14B-Instruct-2512", family: "Mistral" },
  { hfId: "mistralai/Ministral-8B-Instruct-2410", family: "Mistral" },
  { hfId: "mistralai/Mistral-Small-3.1-24B-Instruct-2503", family: "Mistral" },
  { hfId: "microsoft/Phi-4-mini-instruct", family: "Phi" },
  { hfId: "microsoft/phi-4", family: "Phi" },
  { hfId: "zai-org/GLM-5.3-Flash", family: "GLM" },
  { hfId: "zai-org/GLM-5.2", family: "GLM" },
  { hfId: "zai-org/GLM-4.7-Flash", family: "GLM" },
  { hfId: "zai-org/GLM-4.5-Air", family: "GLM" },
  { hfId: "zai-org/GLM-4.5", family: "GLM" },
  { hfId: "moonshotai/Kimi-K2.5", family: "Kimi" },
  { hfId: "moonshotai/Kimi-K3.1-Pro", family: "Kimi" },
  { hfId: "moonshotai/Kimi-K2-Instruct", family: "Kimi" },
  { hfId: "moonshotai/Kimi-K2.6", family: "Kimi" },
  { hfId: "nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16", family: "Nemotron" },
  { hfId: "nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16", family: "Nemotron" },
  { hfId: "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16", family: "Nemotron" },
  { hfId: "nvidia/NVIDIA-Nemotron-Nano-9B-v2", family: "Nemotron" },
  { hfId: "ibm-granite/granite-4.1-30b", family: "Granite" },
  { hfId: "ibm-granite/granite-4.2-8b", family: "Granite" },
  { hfId: "ibm-granite/granite-4.0-h-micro", family: "Granite" },
  { hfId: "ibm-granite/granite-4.1-3b", family: "Granite" },
  { hfId: "ibm-granite/granite-4.0-h-tiny", family: "Granite" },
  { hfId: "MiniMaxAI/MiniMax-M3", family: "MiniMax" },
  { hfId: "MiniMaxAI/MiniMax-M2.5", family: "MiniMax" },
  { hfId: "MiniMaxAI/MiniMax-M2.7", family: "MiniMax" },
];
