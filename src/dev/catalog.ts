import { DEFAULT_LANG, type Lang } from "../lib/langs";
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
  | "gpucompare";

export type DevTarget =
  | { kind: "tool"; page: ToolPageId; query?: string }
  | { kind: "external"; file: string };

export type LocalizedText = Partial<Record<Lang, string>> & { en: string };

export interface Level3Leaf {
  id: string;
  title: LocalizedText;
  meta: LocalizedText;
  badge: LocalizedText;
  target: DevTarget;
}

export interface Level2Branch {
  id: string;
  /** Real dictionary key from src/lib/dict.ts when mapped to an app tool. */
  navKey?: ToolPageId;
  title: LocalizedText;
  desc: LocalizedText;
  /** Keywords in TR + EN for the macOS Spotlight intent engine. */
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

export const pickText = (b: LocalizedText, lang: Lang): string => b[lang] ?? b[DEFAULT_LANG] ?? b.en;

/** Complete 3-tier hierarchy covering all 11 LLMScale tools + 3D Learn + static guides. */
export const DEV_TREE: Level1Pillar[] = [
  {
    id: "calculate",
    title: { tr: "Hesapla", en: "Calculate" },
    sub: { tr: "VRAM · Uyum · Kıyas", en: "VRAM · Fit · Compare" },
    accent: "cobalt",
    branches: [
      {
        id: "sizing",
        navKey: "sizing",
        title: { tr: "VRAM & GPU Fit", en: "VRAM & GPU Fit" },
        desc: {
          tr: "Model ağırlıkları, GQA/MLA KV cache, MoE uzmanları ve vLLM ek yüküyle kesin GPU bellek hesabı.",
          en: "Exact GPU memory from weights, real GQA/MLA KV cache, MoE experts, and measured vLLM overhead.",
        },
        keywords: [
          "vram", "hesapla", "sizing", "calculator", "gpu", "fit", "bellek", "memory",
          "kv", "kv cache", "sığar", "ağırlık", "weight", "fp8", "bf16", "int4", "hız", "tok/s",
        ],
        target: { kind: "tool", page: "sizing" },
        leaves: [
          {
            id: "sizing-qwen72",
            title: { tr: "Qwen2.5 72B · FP8", en: "Qwen2.5 72B · FP8" },
            meta: { tr: "H100 80GB üzerinde canlı hesap", en: "Live sizing on H100 80GB" },
            badge: { tr: "Veri Merkezi", en: "Datacenter" },
            target: { kind: "tool", page: "sizing", query: "m=Qwen%2FQwen2.5-72B-Instruct&wd=fp8&g=h100-80" },
          },
          {
            id: "sizing-dsv3",
            title: { tr: "DeepSeek V3 · MoE", en: "DeepSeek V3 · MoE" },
            meta: { tr: "MLA cache · H200 141GB", en: "MLA cache · H200 141GB" },
            badge: { tr: "MoE / MLA", en: "MoE / MLA" },
            target: { kind: "tool", page: "sizing", query: "m=deepseek-ai%2FDeepSeek-V3&wd=fp8&g=h200-141" },
          },
          {
            id: "sizing-llama8",
            title: { tr: "Llama 3.1 8B · 4090", en: "Llama 3.1 8B · 4090" },
            meta: { tr: "Yerel 24 GB kartta BF16", en: "Local 24 GB card at BF16" },
            badge: { tr: "Yerel GPU", en: "Local GPU" },
            target: { kind: "tool", page: "sizing", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&wd=bf16&g=rtx4090-24" },
          },
        ],
      },
      {
        id: "fit",
        navKey: "fit",
        title: { tr: "Görev Uyumu", en: "Task Fit" },
        desc: {
          tr: "Seçilen modelin kodlama, RAG, ajan, muhakeme veya sohbet görevine ne kadar uyduğunu ölç.",
          en: "Score how well a model fits coding, RAG, agents, reasoning, vision, or high-throughput chat.",
        },
        keywords: ["fit", "görev", "task", "uyum", "hangi model", "kod", "code", "rag", "agent", "ajan", "reasoning"],
        target: { kind: "tool", page: "fit" },
        leaves: [
          {
            id: "fit-code",
            title: { tr: "Kodlama & Ajan", en: "Coding & Agents" },
            meta: { tr: "Qwen3 Coder 30B A3B profili", en: "Qwen3 Coder 30B A3B profile" },
            badge: { tr: "Code", en: "Code" },
            target: { kind: "tool", page: "fit", query: "m=Qwen%2FQwen3-Coder-30B-A3B-Instruct&task=code" },
          },
          {
            id: "fit-rag",
            title: { tr: "RAG & Uzun Bağlam", en: "RAG & Long Context" },
            meta: { tr: "Qwen2.5 72B uzun bağlam testi", en: "Qwen2.5 72B context score" },
            badge: { tr: "RAG", en: "RAG" },
            target: { kind: "tool", page: "fit", query: "m=Qwen%2FQwen2.5-72B-Instruct&task=rag" },
          },
          {
            id: "fit-reason",
            title: { tr: "Muhakeme / Reasoning", en: "Reasoning" },
            meta: { tr: "DeepSeek V3 mimari değerlendirme", en: "DeepSeek V3 evaluation" },
            badge: { tr: "Reasoning", en: "Reasoning" },
            target: { kind: "tool", page: "fit", query: "m=deepseek-ai%2FDeepSeek-V3&task=reasoning" },
          },
        ],
      },
      {
        id: "compare",
        navKey: "compare",
        title: { tr: "Model Kıyasla", en: "Compare Models" },
        desc: {
          tr: "Birden fazla modelin ağırlık, KV cache, mimari ve GPU ihtiyacını yan yana karşılaştır.",
          en: "Compare weights, KV cache per token, architecture, and GPU requirements side by side.",
        },
        keywords: ["compare", "karşılaştır", "kıyas", "kıyasla", "vs", "fark", "yan yana", "model"],
        target: { kind: "tool", page: "compare" },
        leaves: [
          {
            id: "cmp-70b",
            title: { tr: "Llama 3.3 70B vs Qwen2.5 72B", en: "Llama 3.3 70B vs Qwen2.5 72B" },
            meta: { tr: "70B sınıfı doğrudan kıyas", en: "70B-class head-to-head" },
            badge: { tr: "70B Sınıfı", en: "70B Class" },
            target: {
              kind: "tool",
              page: "compare",
              query: "m=meta-llama%2FLlama-3.3-70B-Instruct,Qwen%2FQwen2.5-72B-Instruct",
            },
          },
          {
            id: "cmp-moe",
            title: { tr: "Qwen3 30B MoE vs 32B Dense", en: "Qwen3 30B MoE vs 32B Dense" },
            meta: { tr: "MoE aktif parametre vs dense farkı", en: "MoE active params vs dense" },
            badge: { tr: "MoE vs Dense", en: "MoE vs Dense" },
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
    title: { tr: "Modeli Anla", en: "Understand" },
    sub: { tr: "Anatomi · Eğitim · Config", en: "Anatomy · Train · Config" },
    accent: "teal",
    branches: [
      {
        id: "anatomy",
        navKey: "anatomy",
        title: { tr: "Model Anatomisi", en: "Model Anatomy" },
        desc: {
          tr: "Katman diyagramı, GQA/MLA dikkat başları, MoE uzmanları ve tensör kırılımının görsel röntgeni.",
          en: "Interactive layer diagram, GQA/MLA heads, MoE experts, and tensor breakdown.",
        },
        keywords: ["anatomy", "anatomi", "mimari", "katman", "layer", "gqa", "mla", "moe", "diyagram", "tensör", "röntgen"],
        target: { kind: "tool", page: "anatomy" },
        leaves: [
          {
            id: "anat-dsv3",
            title: { tr: "DeepSeek V3 (MoE + MLA)", en: "DeepSeek V3 (MoE + MLA)" },
            meta: { tr: "Multi-Head Latent Attention yapısı", en: "Multi-Head Latent Attention" },
            badge: { tr: "MLA", en: "MLA" },
            target: { kind: "tool", page: "anatomy", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
          {
            id: "anat-qwen",
            title: { tr: "Qwen2.5 72B (GQA)", en: "Qwen2.5 72B (GQA)" },
            meta: { tr: "80 katman · 64/8 dikkat başı", en: "80 layers · 64/8 attention heads" },
            badge: { tr: "GQA", en: "GQA" },
            target: { kind: "tool", page: "anatomy", query: "m=Qwen%2FQwen2.5-72B-Instruct" },
          },
          {
            id: "anat-llama4",
            title: { tr: "Llama 4 Scout (16E)", en: "Llama 4 Scout (16E)" },
            meta: { tr: "109B toplam · 17B aktif MoE", en: "109B total · 17B active MoE" },
            badge: { tr: "MoE + Vision", en: "MoE + Vision" },
            target: { kind: "tool", page: "anatomy", query: "m=meta-llama%2FLlama-4-Scout-17B-16E-Instruct" },
          },
        ],
      },
      {
        id: "train",
        navKey: "train",
        title: { tr: "Fine-Tune (Eğitim)", en: "Fine-Tune (Train)" },
        desc: {
          tr: "QLoRA, LoRA ve Full Fine-Tune (ZeRO / AdamW) için ağırlık, gradyan ve aktivasyon belleği.",
          en: "Validated training memory for QLoRA, LoRA, and Full Fine-Tune (ZeRO 16Ψ identity).",
        },
        keywords: ["train", "eğitim", "eğit", "fine-tune", "finetune", "lora", "qlora", "zero", "adam", "gradyan", "adapter"],
        target: { kind: "tool", page: "train" },
        leaves: [
          {
            id: "train-qlora",
            title: { tr: "QLoRA (4-bit · 70B)", en: "QLoRA (4-bit · 70B)" },
            meta: { tr: "Tek 48 GB kartta 70B ince ayar", en: "70B fine-tuning on one 48 GB GPU" },
            badge: { tr: "QLoRA", en: "QLoRA" },
            target: { kind: "tool", page: "train", query: "m=meta-llama%2FLlama-3.3-70B-Instruct&mode=qlora&gpu=rtx6000ada-48" },
          },
          {
            id: "train-lora",
            title: { tr: "LoRA (BF16 · 8B)", en: "LoRA (BF16 · 8B)" },
            meta: { tr: "RTX 4090 üzerinde hızlı adaptör", en: "Fast adapter on RTX 4090" },
            badge: { tr: "LoRA", en: "LoRA" },
            target: { kind: "tool", page: "train", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&mode=lora&gpu=rtx4090-24" },
          },
          {
            id: "train-full",
            title: { tr: "Full Fine-Tune (ZeRO)", en: "Full Fine-Tune (ZeRO)" },
            meta: { tr: "Karma hassasiyet AdamW (16Ψ)", en: "Mixed-precision AdamW (16Ψ)" },
            badge: { tr: "Full", en: "Full" },
            target: { kind: "tool", page: "train", query: "m=Qwen%2FQwen2.5-7B-Instruct&mode=full&gpu=h100-80" },
          },
        ],
      },
      {
        id: "config",
        navKey: "config",
        title: { tr: "Config.json Okuyucu", en: "Config.json Explainer" },
        desc: {
          tr: "Hugging Face reposundaki config.json alanlarını düz dile çevirir ve gizli tuzakları gösterir.",
          en: "Plain-language breakdown of any Hugging Face model's config.json fields and quirks.",
        },
        keywords: ["config", "config.json", "json", "rope", "vocab", "hidden_size", "parametre", "oku", "explain"],
        target: { kind: "tool", page: "config" },
        leaves: [
          {
            id: "cfg-qwen",
            title: { tr: "Qwen2.5 72B config.json", en: "Qwen2.5 72B config.json" },
            meta: { tr: "RoPE, GQA ve sliding window alanları", en: "RoPE, GQA, and context fields" },
            badge: { tr: "HF Canlı", en: "Live HF" },
            target: { kind: "tool", page: "config", query: "m=Qwen%2FQwen2.5-72B-Instruct" },
          },
          {
            id: "cfg-dsv3",
            title: { tr: "DeepSeek V3 config.json", en: "DeepSeek V3 config.json" },
            meta: { tr: "MLA rank, routed/shared experts", en: "MLA rank, routed & shared experts" },
            badge: { tr: "MoE Config", en: "MoE Config" },
            target: { kind: "tool", page: "config", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
        ],
      },
      {
        id: "decode",
        navKey: "decode",
        title: { tr: "İsim Çözücü", en: "Model Name Decoder" },
        desc: {
          tr: "Q4_K_M, AWQ, FP8, A3B, Instruct, GGUF gibi model adı etiketlerini tek ekranda çözer.",
          en: "Decode cryptic suffixes like Q4_K_M, AWQ, FP8, A3B, GGUF, and Instruct instantly.",
        },
        keywords: ["decode", "isim", "çöz", "ad", "gguf", "awq", "gptq", "q4_k_m", "exl2", "ne demek", "suffix"],
        target: { kind: "tool", page: "decode" },
        leaves: [
          {
            id: "dec-open",
            title: { tr: "Etiket & Quant Çözücü", en: "Tag & Quant Decoder" },
            meta: { tr: "Herhangi bir HF repo adını yapıştır", en: "Paste any Hugging Face model name" },
            badge: { tr: "Çözücü", en: "Decoder" },
            target: { kind: "tool", page: "decode" },
          },
        ],
      },
    ],
  },
  {
    id: "serve",
    title: { tr: "Sun & Ölçekle", en: "Serve & Scale" },
    sub: { tr: "vLLM · Kapasite · GPU", en: "vLLM · Planner · GPUs" },
    accent: "emerald",
    branches: [
      {
        id: "vllm",
        navKey: "vllm",
        title: { tr: "vLLM Başlatma", en: "vLLM Launch Flags" },
        desc: {
          tr: "Doğru tensor parallel, quantization ve bellek bayraklarını üretir; gerçek vLLM loglarını doğrular.",
          en: "Generate optimal vLLM launch flags and cross-check real startup logs against the engine.",
        },
        keywords: ["vllm", "komut", "cli", "flag", "bayrak", "serve", "başlat", "log", "tp", "tensor parallel", "sun"],
        target: { kind: "tool", page: "vllm" },
        leaves: [
          {
            id: "vllm-72b",
            title: { tr: "Qwen2.5 72B · 2× H100", en: "Qwen2.5 72B · 2× H100" },
            meta: { tr: "TP=2 · üretim başlatma bayrakları", en: "TP=2 · production flags" },
            badge: { tr: "TP=2", en: "TP=2" },
            target: { kind: "tool", page: "vllm", query: "m=Qwen%2FQwen2.5-72B-Instruct&gpu=h100-80&n=2" },
          },
          {
            id: "vllm-8b",
            title: { tr: "Llama 3.1 8B · 4090", en: "Llama 3.1 8B · 4090" },
            meta: { tr: "Tek kart hızlı kurulum & log testi", en: "Single-GPU command & log check" },
            badge: { tr: "1× GPU", en: "1× GPU" },
            target: { kind: "tool", page: "vllm", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&gpu=rtx4090-24&n=1" },
          },
        ],
      },
      {
        id: "serving",
        navKey: "serving",
        title: { tr: "Serving Özeti", en: "Serving Brief" },
        desc: {
          tr: "Modelin reposundan chat template, tool/reasoning parser, sampling ve SGLang/vLLM bayraklarını çıkarır.",
          en: "Extract chat templates, tool/reasoning parsers, quantization, and vLLM/SGLang flags from the repo.",
        },
        keywords: ["serving", "sglang", "parser", "tool", "reasoning", "chat template", "sampling", "mtp", "reçete", "production"],
        target: { kind: "tool", page: "serving" },
        leaves: [
          {
            id: "srv-qwen3",
            title: { tr: "Qwen3 32B Serving", en: "Qwen3 32B Serving" },
            meta: { tr: "Reasoning parser + vLLM/SGLang CLI", en: "Reasoning parser + vLLM/SGLang CLI" },
            badge: { tr: "vLLM + SGLang", en: "vLLM + SGLang" },
            target: { kind: "tool", page: "serving", query: "m=Qwen%2FQwen3-32B" },
          },
          {
            id: "srv-dsv3",
            title: { tr: "DeepSeek V3 Serving", en: "DeepSeek V3 Serving" },
            meta: { tr: "FP8 tensör tespiti + MTP katmanları", en: "FP8 tensor detection + MTP layers" },
            badge: { tr: "MTP", en: "MTP" },
            target: { kind: "tool", page: "serving", query: "m=deepseek-ai%2FDeepSeek-V3" },
          },
        ],
      },
      {
        id: "plan",
        navKey: "plan",
        title: { tr: "Kapasite Planla", en: "Capacity Planner" },
        desc: {
          tr: "Hedef RPS, TTFT ve TPOT değerlerini gereken replika ve toplam GPU sayısına dönüştürür.",
          en: "Turn target RPS, TTFT, and TPOT latency budgets into concrete replica and GPU counts.",
        },
        keywords: ["plan", "kapasite", "trafik", "rps", "replika", "kaç gpu", "ölçek", "scale", "ttft", "tpot", "slo", "latency"],
        target: { kind: "tool", page: "plan" },
        leaves: [
          {
            id: "plan-70b",
            title: { tr: "70B · 10 RPS · H100", en: "70B · 10 RPS · H100" },
            meta: { tr: "FP8 kurumsal üretim yükü", en: "FP8 enterprise workload" },
            badge: { tr: "10 RPS", en: "10 RPS" },
            target: { kind: "tool", page: "plan", query: "m=meta-llama%2FLlama-3.3-70B-Instruct&gpu=h100-80&rps=10&wd=fp8" },
          },
          {
            id: "plan-8b",
            title: { tr: "8B · 40 RPS · L40S", en: "8B · 40 RPS · L40S" },
            meta: { tr: "Yüksek eşzamanlı düşük gecikme", en: "High-concurrency low latency" },
            badge: { tr: "40 RPS", en: "40 RPS" },
            target: { kind: "tool", page: "plan", query: "m=meta-llama%2FLlama-3.1-8B-Instruct&gpu=l40s-48&rps=40&wd=fp8" },
          },
        ],
      },
      {
        id: "gpucompare",
        navKey: "gpucompare",
        title: { tr: "GPU Kıyasla", en: "Compare GPUs" },
        desc: {
          tr: "Veri merkezi, iş istasyonu ve Apple Silicon GPU'ların VRAM, bant genişliği ve TFLOPS kıyası.",
          en: "Compare VRAM, memory bandwidth, FP8/BF16 TFLOPS, and specs across datacenter & local GPUs.",
        },
        keywords: ["gpu", "gpu compare", "h100", "h200", "b200", "b300", "mi300x", "l40s", "4090", "5090", "m4", "vs", "donanım"],
        target: { kind: "tool", page: "gpucompare" },
        leaves: [
          {
            id: "gcmp-nv",
            title: { tr: "H100 vs H200 vs B200", en: "H100 vs H200 vs B200" },
            meta: { tr: "NVIDIA veri merkezi nesil farkı", en: "NVIDIA datacenter generations" },
            badge: { tr: "NVIDIA DC", en: "NVIDIA DC" },
            target: { kind: "tool", page: "gpucompare", query: "g=h100-80,h200-141,b200-192" },
          },
          {
            id: "gcmp-amd",
            title: { tr: "B200 vs MI300X vs MI355X", en: "B200 vs MI300X vs MI355X" },
            meta: { tr: "Bant genişliği & FP8/FP4 tavanı", en: "Bandwidth & FP8/FP4 compute" },
            badge: { tr: "DC Amiral", en: "Flagships" },
            target: { kind: "tool", page: "gpucompare", query: "g=b200-192,mi300x-192,mi355x-288" },
          },
          {
            id: "gcmp-local",
            title: { tr: "RTX 4090 vs 5090 vs M4 Max", en: "RTX 4090 vs 5090 vs M4 Max" },
            meta: { tr: "Masaüstü & unified bellek kıyası", en: "Desktop & unified memory" },
            badge: { tr: "Yerel", en: "Local" },
            target: { kind: "tool", page: "gpucompare", query: "g=rtx4090-24,rtx5090-32,apple-m4max-128" },
          },
        ],
      },
    ],
  },
  {
    id: "learn",
    title: { tr: "Öğren & Keşfet", en: "Learn & Guides" },
    sub: { tr: "3D Rehber · Kılavuzlar", en: "3D Explainer · Reference" },
    accent: "indigo",
    branches: [
      {
        id: "learn3d",
        title: { tr: "3D İnteraktif Rehber", en: "3D Visual Explainer" },
        desc: {
          tr: "Ağırlıklar, KV cache, paralellik ve GPU sınırlarını 3 boyutlu sahneyle sıfırdan anlatır.",
          en: "Interactive 3D scroll walkthrough explaining weights, KV cache, and multi-GPU parallelism.",
        },
        keywords: ["öğren", "learn", "3d", "rehber", "nedir", "başlangıç", "101", "görsel", "explainer"],
        target: { kind: "external", file: "learn.html" },
        leaves: [
          {
            id: "learn-open",
            title: { tr: "LLM 101 · 3D Deneyim", en: "LLM 101 · 3D Experience" },
            meta: { tr: "Etkileşimli bölümler (Three.js)", en: "Interactive chapters (Three.js)" },
            badge: { tr: "3D", en: "3D" },
            target: { kind: "external", file: "learn.html" },
          },
        ],
      },
      {
        id: "guides",
        title: { tr: "Referans Kılavuzlar", en: "Reference Guides" },
        desc: {
          tr: "Aynı doğrulanmış motordan üretilmiş model, GPU ve KV cache / quantization kılavuzları.",
          en: "Engine-generated reference pages for preset models, GPUs, KV cache, attention, and quantization.",
        },
        keywords: ["kılavuz", "guide", "kavram", "concept", "attention", "quantization", "modeller", "gpular", "doküman"],
        target: { kind: "external", file: CONCEPTS_HUB },
        leaves: [
          {
            id: "guide-models",
            title: { tr: "Model Kılavuzları", en: "Model Guides" },
            meta: { tr: "Popüler modellerin hazır VRAM profilleri", en: "Ready-made VRAM profiles per model" },
            badge: { tr: "Modeller", en: "Models" },
            target: { kind: "external", file: MODELS_HUB },
          },
          {
            id: "guide-gpus",
            title: { tr: "GPU Kılavuzları", en: "GPU Guides" },
            meta: { tr: "Her kartın hangi modelleri çalıştırdığı", en: "What fits on every popular GPU" },
            badge: { tr: "GPU'lar", en: "GPUs" },
            target: { kind: "external", file: GPUS_HUB },
          },
          {
            id: "guide-concepts",
            title: { tr: "Kavramlar", en: "Core Concepts" },
            meta: { tr: "KV Cache · GQA/MLA · Quantization", en: "KV Cache · GQA/MLA · Quantization" },
            badge: { tr: "Kavram", en: "Concepts" },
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
