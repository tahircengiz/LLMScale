# LLMScale

**How much GPU memory does an LLM actually need — and what runs it?**

A fast, client-side calculator that models the terms `params × 2` misses, and
names every assumption it makes.

🔗 **[llmscale.app](https://llmscale.app/)** — no account, no backend, no install.  
Also on **[Hugging Face Spaces](https://huggingface.co/spaces/tacengiz/llmscale-vram-calculator)** · Machine-readable reference: **[`llms.txt`](https://llmscale.app/llms.txt)** · **[`llms-full.txt`](https://llmscale.app/llms-full.txt)**.  
Available in 12 languages: English, [Türkçe](https://llmscale.app/tr/), [简体中文](https://llmscale.app/zh/), [हिन्दी](https://llmscale.app/hi/), [Español](https://llmscale.app/es/), [Français](https://llmscale.app/fr/), [Português](https://llmscale.app/pt/), [Bahasa Indonesia](https://llmscale.app/id/), [বাংলা](https://llmscale.app/bn/), [Русский](https://llmscale.app/ru/), [Deutsch](https://llmscale.app/de/), [日本語](https://llmscale.app/ja/).

![The VRAM calculator, sizing DeepSeek-V3 on an H200](docs/media/sizing.png)

## What it accounts for

| | |
|---|---|
| **Weights** | at FP32, FP16/BF16, FP8, INT8 or INT4 — detected from the repo's `quantization_config`, its name, `torch_dtype` or safetensors header |
| **KV cache** | scaled by context window × concurrent users, using each model's **real GQA layout** |
| **MLA / Sparse / Compressed** | DeepSeek's multi-head latent attention caches one compressed latent per layer (~25× smaller than naive math on V3); also models DeepSeek-V3.2 sparse attention and V4 / V4.1 compressed attention + host-resident Engram lookup tables |
| **Hybrid & Sliding Window** | Linear-attention / Mamba layers (`Qwen3.5/3.6/3.8`, `Kimi-K3`) reserve fixed per-sequence state blocks; sliding-window layers (`Gemma 4`, `gpt-oss`) cap KV cache at the window |
| **MoE** | every expert stays resident; decode speed reads only the *active* ones — from the model card for presets, worked out from `config.json` for any other model |
| **Overhead** | vLLM's on each GPU — runtime buffers, the profiling pass's peak and CUDA graphs at the batch it profiles with on that card, checked against 17 real vLLM 0.36 startups, the margin it leaves free included |
| **GPU fit** | which cards hold it, how many users fit — at the full context and at a typical request size with a shared prefix — the maximum context for one user, time to first token, and decode speed as a curve over the batch |

Architecture is pulled **live from the Hugging Face Hub**. Gated repos (Llama,
Gemma, Mistral) can't be read from a browser, so their configs ship in a bundled
database alongside a curated preset list. Repos with no config of their own —
GGUF forks, for instance — are resolved through their `base_model` lineage, and
the page says so.

## Twelve tools

| | |
|---|---|
| **VRAM Sizing** | the calculator |
| **Config Decoder** | a model's config.json in plain language, every answer tied to the lines it came from |
| **Fine-tune** | LoRA, QLoRA and full fine-tune memory — gradients, optimizer state, activations |
| **Task Fit** | is this model right for chat, code, RAG, agents, vision…? Transparent rule-based scoring |
| **Model Anatomy** | a visual X-ray: parameter distribution, weight size at each precision, GQA head grouping, KV growth |
| **Model Compare** | 2–4 models side by side |
| **Name Decoder** | what 70B, A3B, AWQ, GGUF, FP8, MXFP4 actually mean |
| **Capacity Plan** | requests per second, prompt and reply lengths and TTFT / TPOT targets in; replicas, tensor-parallel size and GPU count out, with what limits each replica |
| **Serving Brief** | what a repository's other files say about serving it — chat template and parsers, sampling defaults, quantization read from the tensor names, MTP layers that ship or don't — with vLLM and SGLang flags |
| **vLLM Params** | a tuned `vllm serve` command with per-flag rationale |
| **GPU Compare** | 2–4 GPUs' datasheets side by side — architecture, memory type and bandwidth, dense BF16 / FP8 / FP4 throughput, power, form factor and links, each fact sourced in [`docs/gpu-specs.md`](docs/gpu-specs.md) |
| **LLM 101** | an interactive walkthrough of how a language model works |

![Fine-tuning memory for Llama 3.3 70B under QLoRA](docs/media/finetune.png)

## And the guides around them

Every tool ships its content in the HTML — prerendered at build time, with a
short explainer and questions underneath — and the build generates guides from
the same engine, so a page cannot disagree with the calculator it links into:

| | |
|---|---|
| **Model pages** | one per preset ([42 models](https://llmscale.app/models/) — incl. Qwen3.8, Gemma 4, DeepSeek-V4/V4.1, Kimi-K3, GLM-5.3, gpt-oss, Llama 4): memory by precision and context, the GPUs that hold it, concurrent users, fine-tuning memory |
| **GPU pages** | the cards people search for ([24 GPUs](https://llmscale.app/gpus/) — RTX 4090/5090, L40S, RTX PRO 5000/6000, A100, H100, H200, B200, B300, MI355X, M3 Ultra, Strix Halo, DGX Spark): every preset at BF16, FP8 and INT4, with users and maximum context |
| **Concept guides** | [KV cache size](https://llmscale.app/concepts/kv-cache.html); [GQA, MQA and MLA](https://llmscale.app/concepts/gqa-mqa-mla.html); [quantization and VRAM](https://llmscale.app/concepts/quantization.html) — every number in them computed, not typed |
| **Feed** | a timeline in the manner of X or Threads — short posts on new models, serving engines and GPUs, each with its sources, older ones loading as you scroll; a post about a model carries its memory card from the engine. Posts are drafted with an AI model, reviewed before they go out, and committed as JSON in [`content/feed/`](content/feed/README.md); [`newsroom/`](newsroom/README.md) collects the news and drafts them — the build turns them into a page per post and an RSS feed per language |

Every tool and guide ships in **12 languages** with reciprocal `hreflang` links and `FAQPage` / `TechArticle` / `WebApplication` JSON-LD structured data. Nothing redirects by language: a visitor whose browser preference differs from the page's is offered their language and chooses.

## The numbers are checked, not asserted

The figures that decide the answer are checked against published results, and
each check is a permanent test:

- **Mixed-precision Adam at 16 bytes/parameter** — the ZeRO paper's `2Ψ+2Ψ+12Ψ`.
- **QLoRA fine-tunes a 65B model on one 48 GB card** — the engine puts it at
  43.3 GiB. Checking this found two real errors: an FFN width that was guessed
  rather than read, and NF4 at 0.55 bytes instead of 0.516.
- **MLA caches `(d_c + d_h^R)·l` per token** — DeepSeek-V2 §2.1.3, which also
  states it equals "GQA with only 2.25 groups". Both are tests.
- **gpt-oss-120b fits a single 80 GB GPU** — its own model card. 61.2 of 76.0
  usable GiB at 4-bit.
- **MoE active parameters** — estimated from the real configs and held to their
  model cards: Qwen3-30B-A3B at 3.35B against 3.3B, Mixtral 8x7B at 12.88B
  against 12.9B.
- **83 real Hugging Face repos, pinned** — every family a 2026 data audit found
  misread, run through the resolver from saved Hub answers; the architecture, KV
  cache, weights and active parameters of each are held to a golden file
  ([`scripts/fixtures/configs-regression/`](scripts/fixtures/configs-regression/README.md)).
  Property sweeps check that totals, max users, max context and GPU counts move
  the right way, that forward and reverse answers agree, and that every field
  survives the URL.

The suites run through Node's type stripping, without a build step:

```bash
npm run test:all          # every suite
npm test                  # the VRAM engine
npm run test:mla          # multi-head latent attention, against the paper
npm run test:moe          # MoE active parameters, against model cards
npm run test:train        # fine-tuning memory
npm run test:encoder      # encoder-only models, which keep no KV cache
npm run test:invariants   # guards against silent drift between lists
npm run test:regression   # 83 real repos against the golden file
```

When a change moves a pinned number on purpose, `node scripts/test-regression.ts
--update` rewrites the golden file; commit it with the reason. The sizing follows
vLLM 0.36.0; `npm run vllm:watch` reports what changed since then in the vLLM
files it follows (report only, needs the network).

![Model anatomy for Qwen3 32B](docs/media/anatomy.png)

## How it works

| Component | Formula |
|---|---|
| Weights | the published files at their own precision; otherwise `params × bytes_per_param`, and at INT4 4.25 bits a weight with the embedding and output head at 16-bit (`weightsBytes`) |
| KV cache (GQA/MHA) | `2 × layers × kv_heads × head_dim × bytes × context × concurrency` |
| KV cache (MLA) | `layers × (kv_lora_rank + qk_rope_head_dim) × bytes × context × concurrency` |
| KV cache as vLLM reserves it | sliding layers hold `min(window − 1 + 2 × batched_tokens, context)`, Mamba and linear-attention layers three state blocks, each kind grouped and padded as vLLM groups it (`kvReservedPerSeq`) |
| KV cache (encoder-only) | none: vLLM allocates no cache for BERT-style encoders, so `max_num_seqs` bounds the requests |
| Overhead per GPU | `0.15 GiB + 4 B × max_num_seqs × vocab + max(8 B × batched_tokens × ffn_width ÷ TP, 14 B × max_num_seqs × vocab) + 0.1 GiB + CUDA graphs`; a vision encoder's peak replaces the larger of the two where it exceeds it, and a model vLLM runs through its Transformers backend also counts a 16-bit copy of its embedding table; plus what vLLM leaves free: `0.5 GiB + max(1 GiB, 0.75 × peak)`, 2 GiB on ROCm (`src/lib/overhead.ts`) |
| Decode step | slower of `weights read ÷ (bandwidth × 0.92) + kv_cache of the batch ÷ (bandwidth × 0.75)` and `batch FLOPs ÷ (dense TFLOPS × e)`, plus a cost per layer (0.03 ms on GeForce cards, 0.065 ms elsewhere) and, on several GPUs, two all-reduces per layer (`src/lib/perf.ts`) |
| Time to first token | slower of `prompt FLOPs ÷ (dense TFLOPS × e)` and one read of the weights, plus the same per-layer cost and 5 ms per request |

`e` is 0.9 on GeForce cards, measured with vLLM 0.31.0 on an RTX 4070 Ti (a 2,048-token prompt ran at 97% of the rated BF16 peak; these cards clock above their rating), and 0.6 on other cards, an estimate. On the same card the decode estimate lands within 10% of vLLM 0.36.0's measured step time for dense models and within 20% for MoE models (`scripts/fixtures/vllm/calib-rtx4070ti-2026-12-30.json`, method in [docs/olcum-vllm-0.36-2026-12-30.md](docs/olcum-vllm-0.36-2026-12-30.md)).

The [methodology page](https://llmscale.app/methodology.html) sets these estimates beside every measurement and published figure, misses included.

GPU fit budgets a discrete card at vLLM's default `--gpu-memory-utilization`,
1.0, and counts what vLLM leaves free — the CUDA context and its margin — as
overhead; each card adds vLLM's overhead at its own serve defaults, and every GPU
of a tensor-parallel group repeats it. Unified-memory devices are budgeted at a
share rather than the whole pool — 75% on Apple Silicon (two-thirds below 36 GB),
and 92% of what the GPU reports on Strix Halo (96 GB) and DGX Spark (121.6 GB),
where the operating system uses the same memory.

> These are **planning figures, not guarantees**. Real usage depends on the
> serving engine — vLLM, TGI, llama.cpp — and on paged-attention efficiency.
> Time to first token is estimated for one request alone; the calculator does not
> count queueing. The KV cache is counted layer
> by layer: sliding-window layers (Gemma 2 and 3, gpt-oss) at their window, and
> hybrid models' linear-attention and Mamba layers as a fixed state.

## Privacy

The **calculation** runs in your browser: there is no backend and no account, so
nothing is sent anywhere to be computed. Visits are counted anonymously and
without cookies via self-hosted [Umami](https://umami.is/). Note that the app
keeps its state in the URL, so the model and settings you pick are part of what
that counter receives.

## Tech

Vite · React 19 · TypeScript · Tailwind CSS v4. Three themes — dark, light, and
a translucent "glass" material. Twelve languages, each at its own address; the
news feed is in English and Turkish. No
runtime dependencies beyond React (plus Three.js, code-split into the LLM 101
page alone). The build and the tests run TypeScript directly, so they need a
Node with type stripping on by default (22.18 or newer).

```bash
npm install
npm run dev        # local dev server (serves /tr/ paths from the English entries)
npm run typecheck
npm run build      # → dist/: the app prerendered in every language, the guides, the news feed, sitemap.xml
npm run deploy     # → gh-pages branch
```

## Licence

[GNU AGPL-3.0-only](LICENSE). The tool is free to use and always will be.

AGPL rather than MIT for one reason: LLMScale is a hosted web app, and section 13
covers exactly that case. Run a modified copy for other people over a network and
you owe those users the source of your version. Use it, fork it, learn from the
KV-cache maths — just don't build a closed product on top of it.

Built by [Tahir Ali Cengiz](https://github.com/tahircengiz).
