# Launch post drafts (Updated 2026-12-19)

Not published by anyone except the author. Updated from the original 2026-09-07
drafts to reflect what actually ships today:

- **Open source under AGPL-3.0-only** (`https://github.com/tahircengiz/LLMScale`),
  with permanent verification tests against published results and real vLLM startups.
- **Validated against modern architectures**: GQA, DeepSeek MLA / DSA / compressed
  attention, hybrid linear-attention / Mamba state blocks (`Qwen3.5/3.6/3.8`, `Kimi-K3`),
  sliding-window caps (`Gemma 4`, `gpt-oss`), MoE total vs active weights, host-resident
  lookup/Engram tables, and native FP8/MXFP4 checkpoints.
- **Full suite around the calculator**: fine-tuning (LoRA/QLoRA/full checked against
  ZeRO & QLoRA), decode/TTFT curves, capacity planner, vLLM & SGLang serving brief,
  `config.json` decoder, model-name decoder, and static model/GPU guides in 12 languages.
- **Traffic context (Dec 2026 Umami audit)**: Real external visitors activate at ~50%
  on a blank calculator and average 21.7 events/session, proving strong product pull,
  but distribution is still zero on Reddit, HN, X, and LinkedIn.

---

## 1. r/LocalLLaMA

**Title:**
> Most VRAM calculators still use `params × 2` and miss MLA, hybrid linear-attention state, and MoE active weights — here is the open-source tool I built (with live HF `config.json` parsing)

**Body:**
> When sizing newer open-weight models (`Qwen3.8`, `Gemma 4`, `DeepSeek-V4`, `gpt-oss-120b`, `Kimi-K3`), rule-of-thumb VRAM calculators can be off by 2×–25×:
>
> - **DeepSeek MLA** caches one compressed latent per token per layer (`(kv_lora_rank + qk_rope_head_dim) × layers`), not `2 × kv_heads × head_dim`. On DeepSeek-V3 that is **0.54 GiB** at 8k context vs **13.34 GiB** from the naive formula (~25× off).
> - **Hybrid linear-attention / Mamba models** (like `Qwen3.8-27B` or `Qwen3.6-35B-A3B`) only run full KV-cache attention on a fraction of layers — the rest hold fixed-size recurrent state blocks per sequence.
> - **Sliding-window models** (`Gemma 4`, `gpt-oss`) cap KV cache on sliding layers once context passes the window, so long context grows much slower than dense attention.
> - **MoE models** keep *all* experts in VRAM (weights), while decode bandwidth reads only the *active* experts per token.
> - **vLLM overhead** isn't a flat 1 GB guess — CUDA graphs, paged-attention blocks, and engine reserve change by GPU tier.
>
> I built **LLMScale** to read any model's `config.json` live from Hugging Face Hub and compute weights, KV/state cache, context, concurrency, decode/TTFT speed, fine-tuning memory (LoRA/QLoRA/full), and tuned `vllm serve` flags — entirely in your browser:
>
> - Live app: https://tahircengiz.github.io/LLMScale/
> - Source (AGPL-3.0): https://github.com/tahircengiz/LLMScale
>
> Every formula is shown on the page and pinned by permanent tests against published results (ZeRO's 16 B/param mixed-precision Adam, QLoRA 65B on a single 48 GB card, DeepSeek-V2 §2.1.3 MLA, `gpt-oss-120b` on one 80 GB GPU, and real vLLM startups).
>
> Free, no account, no backend for the calculation itself (visits are counted anonymously via self-hosted cookieless Umami; because settings live in the URL for sharing, the chosen model/settings are part of the URL counted).
>
> Try it on a model you already run locally (`Qwen3.8-27B`, `Gemma 4 31B`, `gpt-oss-120b`, etc.) — if a number disagrees with what you see in `nvidia-smi` / vLLM logs, open an issue and I'll fix the engine and add a regression test.

---

## 2. Hacker News (Show HN)

**Best posting window:** Tue–Thu, 15:00–17:00 TRT (07:00–09:00 US Central / 12:00–14:00 UTC).

**Title:**
> Show HN: LLMScale – Open-source browser VRAM calculator for GQA, MLA, hybrid and MoE LLMs

**First comment (author comment right after submitting):**
> Hi HN — I built LLMScale because I kept doing LLM capacity planning on napkins and getting tripped up by modern architectures: https://tahircengiz.github.io/LLMScale/ (AGPL-3.0 source: https://github.com/tahircengiz/LLMScale).
>
> Most online calculators reduce memory to `params × bytes + naive KV cache`. That breaks badly on current open-weight releases:
>
> 1. **MLA & compressed attention (DeepSeek-V3/V4):** naive KV arithmetic overstates DeepSeek-V3's 8k KV cache by ~25× (13.34 GiB vs 0.54 GiB real).
> 2. **Hybrid attention + linear/Mamba layers (`Qwen3.5/3.6/3.8`, `Kimi-K3`):** only a subset of layers allocate KV cache; the rest allocate fixed per-sequence state blocks.
> 3. **Sliding-window layers (`Gemma 4`, `gpt-oss`):** KV cache caps at the window on sliding layers instead of growing linearly with context.
> 4. **Host-resident lookup/Engram tables (`Qwen3.8-Flash-Next`, `DeepSeek-V4.1`):** massive embedding tables that live in host RAM rather than GPU VRAM.
> 5. **Native quantized checkpoints:** MXFP4/FP8 checkpoints are sized from their actual tensor metadata rather than assuming BF16.
>
> The working rule in the repo is "measure, don't assert": permanent unit tests pin the engine to ZeRO's 16 B/param identity, QLoRA 65B fitting a single 48 GB GPU, DeepSeek-V2 §2.1.3 MLA, `gpt-oss-120b` fitting one 80 GB card, and real vLLM startup measurements.
>
> Around the VRAM calculator, the same engine powers a capacity planner (RPS/latency → replicas & TP/PP/DP-EP layouts), a `vllm serve` flag generator, fine-tuning memory, a `config.json` plain-language explainer, and a model-name decoder (`A3B`, `NVFP4`, `Q4_K_M`, etc.).
>
> Everything computes client-side in the browser with no account and no backend (anonymous cookieless Umami counts pageviews, and since config lives in the URL for sharing, URL parameters are included in pageviews). Happy to take bug reports on any Hugging Face repo whose `config.json` it misreads!

---

## 3. Hugging Face Discussions (Model-specific replies)

Use when answering real VRAM / GPU sizing questions on trending model discussions (replace `<HF_ID>` with the repo):

> If you want the exact breakdown for your context length and concurrency, you can load this repo's `config.json` directly in LLMScale (open-source, runs in the browser):
> https://tahircengiz.github.io/LLMScale/?m=<HF_ID>
>
> It separates weights, KV / hybrid state cache, and vLLM overhead, shows which single/multi-GPU setups fit, and generates matching `vllm serve` flags (`vllm.html?m=<HF_ID>`).

---

## 4. X / Twitter & LinkedIn Short Launch Post

**English (X / LinkedIn):**
> Built an open-source, browser-based LLM VRAM & capacity planner that actually reads Hugging Face `config.json` live: **LLMScale**.
>
> Most calculators still do `params × 2` and miss:
> - DeepSeek MLA / compressed KV cache (up to 25× smaller than naive math)
> - Hybrid linear-attention / Mamba state (`Qwen3.8`, `Kimi-K3`)
> - Sliding-window KV caps (`Gemma 4`, `gpt-oss`)
> - MoE total memory vs active decode speed
> - Real vLLM overhead, LoRA/QLoRA fine-tuning, and `vllm serve` flags
>
> Try it free (no login): https://tahircengiz.github.io/LLMScale/
> GitHub (AGPL-3.0): https://github.com/tahircengiz/LLMScale

**Türkçe (LinkedIn):**
> Yeni nesil açık ağırlıklı LLM'lerin (`Qwen3.8`, `Gemma 4`, `DeepSeek-V4`, `gpt-oss-120b`) GPU belleği ve kapasite planlaması için açık kaynaklı (AGPL-3.0) bir tarayıcı aracı geliştirdim: **LLMScale** (Türkçe ve 11 dil daha destekli).
>
> Klasik `parametre × 2` hesaplayıcılarının kaçırdığı detayları doğrudan Hugging Face `config.json` üzerinden okuyor:
> - GQA, DeepSeek MLA / sıkıştırılmış dikkat ve sliding-window KV cache sınırları
> - Hibrit lineer dikkat / Mamba durum blokları ve MoE toplam/aktif parametre ayrımı
> - LoRA / QLoRA / tam fine-tune belleği, kapasite planlayıcı ve hazır `vllm serve` parametreleri
>
> Ücretsiz, hesapsız ve tamamen tarayıcıda çalışıyor:
> https://tahircengiz.github.io/LLMScale/tr/
> GitHub: https://github.com/tahircengiz/LLMScale

---

## 5. High-Value Ecosystem Backlink Targets (Evergreen)

Submit clean, non-spammy PRs / listings to get real domain authority and Google crawl trust:
1. **Hugging Face Space (`tacengiz-llmscale-vram-calculator`)**: Add rich tags (`vram`, `calculator`, `vllm`, `qwen3`, `gemma4`, `deepseek`, `gpu`, `sizing`) and direct links to the model guides, vLLM helper, and GitHub repo.
2. **GitHub Awesome Lists**:
   - `awesome-llm` / `awesome-local-ai` / `awesome-vllm` / `awesome-selfhosted-ai` (under Tools / Calculators).
3. **GitHub Repo Topics & About**:
   - Ensure the repo About URL points to `https://tahircengiz.github.io/LLMScale/` (or the new custom domain once migrated) with topics: `llm`, `vram-calculator`, `vllm`, `gpu`, `kv-cache`, `moe`, `fine-tuning`, `qlora`, `huggingface`.
