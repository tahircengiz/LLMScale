import { translate, type Key, type Lang } from "../lib/dict";
import { CONCEPTS_HUB, GPUS_HUB, MODELS_HUB } from "../lib/staticPages";

export type ToolPageId =
  | "sizing"
  | "fit"
  | "compare"
  | "anatomy"
  | "train"
  | "config"
  | "decode"
  | "serving"
  | "vllm"
  | "plan"
  | "gpucompare"
  | "learn";

export type DevTarget =
  | { kind: "tool"; page: ToolPageId; query?: string }
  | { kind: "external"; file: string };

/** Either a dictionary key (translated in all 12 enabled languages) or a universal literal. */
export type LocalizedText = { key: Key } | string;

const k = (key: Key): LocalizedText => ({ key });

export interface Level3Leaf {
  id: string;
  title: LocalizedText;
  meta: LocalizedText;
  badge: LocalizedText;
  target: DevTarget;
}

export interface Level2Branch {
  id: string;
  /** Real page identifier when mapped to an in-app tool. */
  navKey?: ToolPageId;
  title: LocalizedText;
  desc: LocalizedText;
  /** Cross-lingual universal keywords for Spotlight matching (active locale title & desc are also searched). */
  keywords: string[];
  target: DevTarget;
  leaves: Level3Leaf[];
}

export interface Level1Pillar {
  id: "calculate" | "understand" | "serve" | "learn";
  title: LocalizedText;
  sub: LocalizedText;
  /** Accent hint drawn from Kobalt's signal ramp. */
  accent: "cobalt" | "teal" | "emerald" | "indigo";
  branches: Level2Branch[];
}

export const pickText = (b: LocalizedText, lang: Lang): string =>
  typeof b === "string" ? b : translate(lang, b.key);

/** Complete 3-tier hierarchy covering all 11 LLMScale tools + 3D Learn + static guides. */
export const DEV_TREE: Level1Pillar[] = [
  {
    id: "calculate",
    title: k("hub.p.calc"),
    sub: k("hub.p.calcSub"),
    accent: "cobalt",
    branches: [
      {
        id: "sizing",
        navKey: "sizing",
        title: k("nav.sizing"),
        desc: k("nav.desc.sizing"),
        keywords: [
          "vram", "hesapla", "sizing", "calculator", "gpu", "fit", "bellek", "memory",
          "kv", "kv cache", "sigar", "agirlik", "weight", "fp8", "bf16", "int4", "hiz", "tok/s",
        ],
        target: { kind: "tool", page: "sizing" },
        leaves: [
          {
            id: "sizing-qwen72",
            title: "Qwen2.5 72B · FP8",
            meta: k("hub.l.qwen72"),
            badge: k("hub.badge.dc"),
            target: { kind: "tool", page: "sizing", query: "m=Qwen%2FQwen2.5-72B-Instruct&wd=fp8&g=h100-80" },
          },
          {
            id: "sizing-dsv3",
            title: "DeepSeek V3 · MoE",
            meta: "MLA cache · H200 141GB",
            badge: "MoE / MLA",
            target: { kind: "tool", page: "sizing", query: "m=deepseek-ai%2FDeepSeek-V3&wd=fp8&g=h200-141" },
          },
          {
            id: "sizing-llama8",
            title: "Llama 3.1 8B · 4090",
            meta: k("hub.l.llama8"),
            badge: k("hub.badge.local"),
            target: { kind: "tool", page: "sizing", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&wd=bf16&g=rtx4090-24" },
          },
        ],
      },
      {
        id: "fit",
        navKey: "fit",
        title: k("nav.fit"),
        desc: k("nav.desc.fit"),
        keywords: ["fit", "gorev", "task", "uyum", "hangi model", "kod", "code", "rag", "agent", "ajan", "reasoning"],
        target: { kind: "tool", page: "fit" },
        leaves: [
          {
            id: "fit-code",
            title: k("hub.l.fitCodeT"),
            meta: k("hub.l.fitCodeM"),
            badge: "Code",
            target: { kind: "tool", page: "fit", query: "m=Qwen%2FQwen3-Coder-30B-A3B-Instruct&task=code" },
          },
          {
            id: "fit-rag",
            title: k("hub.l.fitRagT"),
            meta: k("hub.l.fitRagM"),
            badge: "RAG",
            target: { kind: "tool", page: "fit", query: "m=Qwen%2FQwen2.5-72B-Instruct&task=rag" },
          },
          {
            id: "fit-reason",
            title: k("fit.task.reasoning"),
            meta: k("hub.l.fitReasonM"),
            badge: "Reasoning",
            target: { kind: "tool", page: "fit", query: "m=deepseek-ai%2FDeepSeek-V3&task=reasoning" },
          },
        ],
      },
      {
        id: "compare",
        navKey: "compare",
        title: k("nav.compare"),
        desc: k("nav.desc.compare"),
        keywords: ["compare", "karsilastir", "kiyas", "kiyasla", "vs", "fark", "yan yana", "model"],
        target: { kind: "tool", page: "compare" },
        leaves: [
          {
            id: "cmp-70b",
            title: "Llama 3.3 70B vs Qwen2.5 72B",
            meta: k("hub.l.cmp70"),
            badge: k("hub.badge.class70"),
            target: {
              kind: "tool",
              page: "compare",
              query: "m=meta-llama%2FLlama-3.3-70B-Instruct,Qwen%2FQwen2.5-72B-Instruct",
            },
          },
          {
            id: "cmp-moe",
            title: "Qwen3 30B MoE vs 32B Dense",
            meta: k("hub.l.cmpMoe"),
            badge: "MoE vs Dense",
            target: {
              kind: "tool",
              page: "compare",
              query: "m=Qwen%2FQwen3-30B-A3B,Qwen%2FQwen3-32B",
            },
          },
        ],
      },
    ],
  },
  {
    id: "understand",
    title: k("hub.p.understand"),
    sub: k("hub.p.understandSub"),
    accent: "teal",
    branches: [
      {
        id: "anatomy",
        navKey: "anatomy",
        title: k("nav.anatomy"),
        desc: k("nav.desc.anatomy"),
        keywords: ["anatomy", "anatomi", "mimari", "katman", "layer", "gqa", "mla", "moe", "diyagram", "tensor", "rontgen"],
        target: { kind: "tool", page: "anatomy" },
        leaves: [
          {
            id: "anat-dsv3",
            title: "DeepSeek V3 (MoE + MLA)",
            meta: "Multi-Head Latent Attention",
            badge: "MLA",
            target: { kind: "tool", page: "anatomy", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
          {
            id: "anat-qwen",
            title: "Qwen2.5 72B (GQA)",
            meta: k("hub.l.anatQwen"),
            badge: "GQA",
            target: { kind: "tool", page: "anatomy", query: "m=Qwen%2FQwen2.5-72B-Instruct" },
          },
          {
            id: "anat-llama4",
            title: "Llama 4 Scout (16E)",
            meta: k("hub.l.anatLlama4"),
            badge: "MoE + Vision",
            target: { kind: "tool", page: "anatomy", query: "m=meta-llama%2FLlama-4-Scout-17B-16E-Instruct" },
          },
        ],
      },
      {
        id: "train",
        navKey: "train",
        title: k("nav.train"),
        desc: k("nav.desc.train"),
        keywords: ["train", "egitim", "egit", "fine-tune", "finetune", "lora", "qlora", "zero", "adam", "gradyan", "adapter"],
        target: { kind: "tool", page: "train" },
        leaves: [
          {
            id: "train-qlora",
            title: "QLoRA (4-bit · 70B)",
            meta: k("hub.l.trainQlora"),
            badge: "QLoRA",
            target: { kind: "tool", page: "train", query: "m=meta-llama%2FLlama-3.3-70B-Instruct&mode=qlora&gpu=rtx6000ada-48" },
          },
          {
            id: "train-lora",
            title: "LoRA (BF16 · 8B)",
            meta: k("hub.l.trainLora"),
            badge: "LoRA",
            target: { kind: "tool", page: "train", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&mode=lora&gpu=rtx4090-24" },
          },
          {
            id: "train-full",
            title: "Full Fine-Tune (ZeRO)",
            meta: k("hub.l.trainFull"),
            badge: "Full",
            target: { kind: "tool", page: "train", query: "m=Qwen%2FQwen2.5-7B-Instruct&mode=full&gpu=h100-80" },
          },
        ],
      },
      {
        id: "config",
        navKey: "config",
        title: k("nav.config"),
        desc: k("nav.desc.config"),
        keywords: ["config", "config.json", "json", "rope", "vocab", "hidden_size", "parametre", "oku", "explain"],
        target: { kind: "tool", page: "config" },
        leaves: [
          {
            id: "cfg-qwen",
            title: "Qwen2.5 72B config.json",
            meta: k("hub.l.cfgQwen"),
            badge: k("hub.badge.liveHf"),
            target: { kind: "tool", page: "config", query: "m=Qwen%2FQwen2.5-72B-Instruct" },
          },
          {
            id: "cfg-dsv3",
            title: "DeepSeek V3 config.json",
            meta: k("hub.l.cfgDsv3"),
            badge: "MoE Config",
            target: { kind: "tool", page: "config", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
        ],
      },
      {
        id: "decode",
        navKey: "decode",
        title: k("nav.decode"),
        desc: k("nav.desc.decode"),
        keywords: ["decode", "isim", "coz", "ad", "gguf", "awq", "gptq", "q4_k_m", "exl2", "ne demek", "suffix"],
        target: { kind: "tool", page: "decode" },
        leaves: [
          {
            id: "dec-open",
            title: k("hub.l.decT"),
            meta: k("hub.l.decM"),
            badge: k("hub.badge.decoder"),
            target: { kind: "tool", page: "decode" },
          },
        ],
      },
    ],
  },
  {
    id: "serve",
    title: k("hub.p.serve"),
    sub: k("hub.p.serveSub"),
    accent: "emerald",
    branches: [
      {
        id: "vllm",
        navKey: "vllm",
        title: k("nav.vllm"),
        desc: k("nav.desc.vllm"),
        keywords: ["vllm", "komut", "cli", "flag", "bayrak", "serve", "baslat", "log", "tp", "tensor parallel", "sun"],
        target: { kind: "tool", page: "vllm" },
        leaves: [
          {
            id: "vllm-72b",
            title: "Qwen2.5 72B · 2× H100",
            meta: k("hub.l.vllm72"),
            badge: "TP=2",
            target: { kind: "tool", page: "vllm", query: "m=Qwen%2FQwen2.5-72B-Instruct&gpu=h100-80&n=2" },
          },
          {
            id: "vllm-8b",
            title: "Llama 3.1 8B · 4090",
            meta: k("hub.l.vllm8"),
            badge: "1× GPU",
            target: { kind: "tool", page: "vllm", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&gpu=rtx4090-24&n=1" },
          },
        ],
      },
      {
        id: "serving",
        navKey: "serving",
        title: k("nav.serving"),
        desc: k("nav.desc.serving"),
        keywords: ["serving", "sglang", "parser", "tool", "reasoning", "chat template", "sampling", "mtp", "recete", "production"],
        target: { kind: "tool", page: "serving" },
        leaves: [
          {
            id: "srv-qwen3",
            title: "Qwen3 32B Serving",
            meta: "Reasoning parser + vLLM/SGLang CLI",
            badge: "vLLM + SGLang",
            target: { kind: "tool", page: "serving", query: "m=Qwen%2FQwen3-32B" },
          },
          {
            id: "srv-dsv3",
            title: "DeepSeek V3 Serving",
            meta: k("hub.l.srvDsv3"),
            badge: "MTP",
            target: { kind: "tool", page: "serving", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
        ],
      },
      {
        id: "plan",
        navKey: "plan",
        title: k("nav.plan"),
        desc: k("nav.desc.plan"),
        keywords: ["plan", "kapasite", "trafik", "rps", "replika", "kac gpu", "olcek", "scale", "ttft", "tpot", "slo", "latency"],
        target: { kind: "tool", page: "plan" },
        leaves: [
          {
            id: "plan-70b",
            title: "70B · 10 RPS · H100",
            meta: k("hub.l.plan70"),
            badge: "10 RPS",
            target: { kind: "tool", page: "plan", query: "m=meta-llama%2FLlama-3.3-70B-Instruct&gpu=h100-80&rps=10&wd=fp8" },
          },
          {
            id: "plan-8b",
            title: "8B · 40 RPS · L40S",
            meta: k("hub.l.plan8"),
            badge: "40 RPS",
            target: { kind: "tool", page: "plan", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&gpu=l40s-48&rps=40&wd=fp8" },
          },
        ],
      },
      {
        id: "gpucompare",
        navKey: "gpucompare",
        title: k("nav.gpucompare"),
        desc: k("nav.desc.gpucompare"),
        keywords: ["gpu", "gpu compare", "h100", "h200", "b200", "b300", "mi300x", "l40s", "4090", "5090", "m4", "vs", "donanim"],
        target: { kind: "tool", page: "gpucompare" },
        leaves: [
          {
            id: "gcmp-nv",
            title: "H100 vs H200 vs B200",
            meta: k("hub.l.gcmpNv"),
            badge: "NVIDIA DC",
            target: { kind: "tool", page: "gpucompare", query: "g=h100-80,h200-141,b200-192" },
          },
          {
            id: "gcmp-amd",
            title: "B200 vs MI300X vs MI355X",
            meta: k("hub.l.gcmpAmd"),
            badge: k("hub.badge.flagships"),
            target: { kind: "tool", page: "gpucompare", query: "g=b200-192,mi300x-192,mi355x-288" },
          },
          {
            id: "gcmp-local",
            title: "RTX 4090 vs 5090 vs M4 Max",
            meta: k("hub.l.gcmpLocal"),
            badge: k("hub.badge.localShort"),
            target: { kind: "tool", page: "gpucompare", query: "g=rtx4090-24,rtx5090-32,apple-m4max-128" },
          },
        ],
      },
    ],
  },
  {
    id: "learn",
    title: k("hub.p.learn"),
    sub: k("hub.p.learnSub"),
    accent: "indigo",
    branches: [
      {
        id: "learn",
        navKey: "learn",
        title: k("nav.learn"),
        desc: k("nav.desc.learn"),
        keywords: ["ogren", "learn", "lab", "rehber", "nedir", "baslangic", "101", "gorsel", "explainer", "kv", "moe", "prefill", "decode"],
        target: { kind: "tool", page: "learn" },
        leaves: [
          {
            id: "learn-open",
            title: k("hub.l.learnT"),
            meta: k("hub.l.learnM"),
            badge: "Lab",
            target: { kind: "tool", page: "learn" },
          },
        ],
      },
      {
        id: "guides",
        title: k("nav.guides"),
        desc: k("hub.b.guidesDesc"),
        keywords: ["kilavuz", "guide", "kavram", "concept", "attention", "quantization", "modeller", "gpular", "dokuman"],
        target: { kind: "external", file: CONCEPTS_HUB },
        leaves: [
          {
            id: "guide-models",
            title: k("hub.l.gModelsT"),
            meta: k("hub.l.gModelsM"),
            badge: k("hub.badge.models"),
            target: { kind: "external", file: MODELS_HUB },
          },
          {
            id: "guide-gpus",
            title: k("hub.l.gGpusT"),
            meta: k("hub.l.gGpusM"),
            badge: k("hub.badge.gpus"),
            target: { kind: "external", file: GPUS_HUB },
          },
          {
            id: "guide-concepts",
            title: k("hub.l.gConceptsT"),
            meta: "KV Cache · GQA/MLA · Quantization · Prefill/Decode · MoE · LoRA",
            badge: k("hub.badge.concepts"),
            target: { kind: "external", file: CONCEPTS_HUB },
          },
        ],
      },
    ],
  },
];

export const ALL_BRANCHES: { pillar: Level1Pillar; branch: Level2Branch }[] = DEV_TREE.flatMap((pillar) =>
  pillar.branches.map((branch) => ({ pillar, branch }))
);

export function findBranchByPage(page: ToolPageId): { pillar: Level1Pillar; branch: Level2Branch } | undefined {
  return ALL_BRANCHES.find((x) => x.branch.navKey === page);
}
