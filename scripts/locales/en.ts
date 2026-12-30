// English: the words of the built guides (types.ts says what each one is).

import type { PageText } from "./types.ts";

const en: PageText = {
  section: { models: "Models", gpus: "GPUs", concepts: "Concepts", feed: "Feed", crumbs: "Breadcrumb" },
  join: { sentence: " ", list: ", ", colon: ": " },

  model: {
    direct: ({ name, ctx, bf16, int4, bf16Gpu, int4Gpu }) =>
      `${name} needs about ${bf16} of GPU memory at BF16 and ${int4} at INT4 (${ctx} context, one user); ${bf16Gpu === int4Gpu ? `${bf16Gpu} is enough for either` : `${bf16Gpu} is enough at BF16 and ${int4Gpu} at INT4`}.`,
    attention: {
      mla: ({ dims, ratio }) =>
        `It uses multi-head latent attention (MLA): each layer caches one compressed ${dims}-dimensional latent per token instead of keys and values for every head, which makes its KV cache ${ratio} smaller than the usual formula would give.`,
      mqa: ({ heads }) =>
        `It uses multi-query attention: all ${heads} query heads share a single key-value head, so its KV cache is ${heads}× smaller than full multi-head attention would need.`,
      gqa: ({ heads, kvHeads, ratio }) =>
        `It uses grouped-query attention: ${heads} query heads share ${kvHeads} key-value heads, so its KV cache is ${ratio} smaller than full multi-head attention would need.`,
      mha: ({ heads }) =>
        `It uses full multi-head attention: each of its ${heads} heads keeps its own keys and values, so the KV cache is as large as its head count makes it.`,
    },
    lede: {
      size: ({ name, params, layers }) => `${name} has ${params} parameters in ${layers} layers.`,
      moe: ({ active, total }) =>
        `It is a Mixture-of-Experts model with about ${active} of its ${total} parameters active per token: memory has to hold all of them, while each token passes through only the active share.`,
      context: ({ max, kv }) => `It takes up to ${max} tokens of context; one user at that length needs ${kv} of KV cache at FP16 on top of the weights.`,
      gated: "Its repository is gated on Hugging Face, so LLMScale ships its architecture in a bundled database.",
    },
    title: (name) => `${name} VRAM Requirements`,
    description: ({ name, ctx, bf16, int4 }) =>
      `${name} VRAM at ${ctx}: ${bf16} (BF16), ${int4} (INT4). Memory by precision & context, matching GPUs, concurrency and fine-tuning.`,
    h1: (name) => `${name}: how much VRAM does it need?`,
    oneUser: "one user",
    ctx: (k) => `${k} context`,
    answer: ({ weights, kv, overhead, int4 }) =>
      `${weights} of weights, ${kv} of KV cache and ${overhead} of vLLM's overhead. At INT4 the same workload needs ${int4}.`,
    specLayers: (n) => `${n} layers`,
    specMaxContext: (k) => `${k} max context`,
    specHeads: ({ heads, kvHeads }) => `${heads}/${kvHeads} heads`,
    h2Memory: (name) => `${name} memory by precision and context`,
    thPrecision: "Precision",
    kvCache: "KV cache",
    tableNote:
      "One user, FP16 KV cache and vLLM's overhead on one GPU at its defaults for a card under 70 GB. Quantizing shrinks the weights, not the KV cache, so the saving narrows as the context grows.",
    h2Holds: "Which single GPUs hold it",
    noSingleGpu: "no single GPU holds it; the counts are in the table below.",
    fitNote: (ctx) =>
      `At ${ctx} context for one user, the smallest cards first. A discrete card is budgeted at vLLM's default, all of its memory, a unified-memory device at the share its GPU can address, and each carries vLLM's overhead at its own defaults.`,
    h2Count: (name) => `How many GPUs does ${name} need?`,
    count: {
      assume: ({ ctx, util, shared }) =>
        `The fewest GPUs that serve it at ${ctx} context for one user, with an FP16 KV cache. Under each count: how the model is split, and the memory the fullest GPU needs. vLLM may use ${util}% of each GPU's memory (its default; ${shared}% on unified memory), and every GPU carries its own overhead.`,
      tp: ({ heads, kvHeads }) =>
        `TP n is tensor parallelism over n GPUs: vLLM only accepts an n that divides the ${heads} attention heads evenly and fits the ${kvHeads} key-value heads.`,
      pp: "PP n splits the layers into n pipeline stages, where that takes fewer GPUs.",
      ep: "DP n + EP runs n data-parallel groups that share out the experts.",
      over: (limit) => `>${limit}: more than ${limit} GPUs.`,
      unified: "✗: does not fit; a unified-memory machine counts as a single device.",
      apple: "Apple Silicon is not listed, because vLLM does not run on it.",
      estimate: "These counts are estimates: LLMScale has not measured a multi-GPU setup, so leave headroom.",
      method: "How the numbers are calculated and checked",
    },
    h2Users: "How many users fit",
    doesNotFit: "does not fit",
    usersNote: (ctx) => `Users at ${ctx} context each, on one card. ✗: the weights leave no room for even one.`,
    noCard: "No single card here holds it at any precision; serving it means splitting it across several GPUs with tensor parallelism.",
    h2FineTune: (name) => `Fine-tuning ${name}`,
    thMethod: "Method",
    thMemory: "Memory",
    thSmallestGpu: "Smallest GPU",
    modes: { full: "Full fine-tune", lora: "LoRA (rank 16, attention)", qlora: "QLoRA (rank 16, attention)" },
    sharded: "several GPUs, sharded",
    trainNote:
      "Sequence length 2,048, batch size 1, gradient checkpointing on, Adam. Full fine-tuning keeps 16 bytes per parameter before activations; QLoRA stores the frozen base in 4-bit NF4.",
    h2Source: "Where the numbers come from",
    kvFormula: {
      mla: "With MLA the KV cache is <code>layers × (kv_lora_rank + qk_rope_head_dim) × bytes × context × users</code>.",
      heads: "The KV cache is <code>2 × layers × key-value heads × head dimension × bytes × context × users</code>.",
    },
    windowNote: ({ sliding, layers, window, pastWindow, fullLayers }) =>
      ` ${sliding} of its ${layers} layers attend over a sliding window of the last ${window} tokens and hold no more than that, so past it each further token adds ${pastWindow} KiB, the other ${fullLayers} layers' share.`,
    source: ({ kvFormula, name, kib, windowNote }) =>
      `Weights are <code>parameters × bytes per parameter</code>. ${kvFormula} For ${name} that is ${kib} KiB per token at FP16.${windowNote} These are capacity-planning figures: the serving engine — vLLM, TGI, llama.cpp — and its paged-attention efficiency still move the real number.`,
    more: ({ kvCache, attention }) => `More on <a href="${kvCache}">KV cache size</a> and on <a href="${attention}">GQA, MQA and MLA</a>.`,
    h2Work: (name) => `Work with ${name}`,
    links: {
      size: "Size it for your workload",
      train: "Fine-tuning memory",
      vllm: "vLLM parameters",
      anatomy: "Model anatomy",
      config: "Its config.json, explained",
      serving: "What its files say about serving it",
    },
    h2Family: (family) => `Other ${family} models`,
  },

  gpu: {
    lede: {
      unified: ({ name, total, vram, usable, apple }) =>
        `${name} shares ${total} GB of memory between CPU and GPU; by default the GPU can address about ${vram} GB of it, and LLMScale budgets ${usable} for a model${apple ? "" : ", 92% of what the GPU reports, leaving some for the operating system"}.`,
      discrete: ({ name, vram, usable }) =>
        `${name} has ${vram} GB of memory. LLMScale budgets ${usable} of it, all the card reports, as vLLM does by default (--gpu-memory-utilization 1.0). What vLLM leaves free, the CUDA or ROCm context and a safety margin, is counted in each model's overhead.`,
      bandwidth: (bw) => `Its memory bandwidth, ${bw} GB/s, is what limits generation speed once a model fits.`,
      apple: "vLLM has no Metal backend, so models run on it with llama.cpp or MLX.",
      counts: ({ models, bf16, fp8, int4 }) =>
        `Of the ${models} popular open models below, ${bf16} fit at BF16, ${fp8} at FP8 and ${int4} at INT4 with an 8k context for one user.`,
    },
    title: (name) => `Which LLMs Fit on ${name}?`,
    description: ({ name, usable, models, bf16, int4 }) =>
      `LLMs on ${name} (${usable} usable): ${int4}/${models} models fit in INT4, ${bf16} in BF16 — with users and max context.`,
    h1: (name) => `Which LLMs fit on ${name}?`,
    doesNotFit: " (does not fit)",
    thModel: "Model",
    thUsers: "Users",
    thMaxContext: "Max context",
    tableNote:
      "Memory at 8k context for one user (the model's maximum, where that is shorter), FP16 KV cache and vLLM's overhead at this card's defaults. Users (each at 8k) and maximum context are for the highest precision that fits.",
    usableMemory: "usable memory",
    answer: ({ models, bf16, int4 }) => `${int4} of ${models} models fit at INT4, ${bf16} at BF16.`,
    h2Fit: (name) => `Which LLMs fit on ${name}`,
    quantization: (href) => `What BF16, FP8 and INT4 mean for memory: <a href="${href}">quantization and VRAM</a>.`,
    parallel:
      "A model that does not fit one card can still run across several: tensor parallelism splits its weights and KV cache between them. The calculator works out how many.",
    h2Size: (name) => `Size a model on ${name}`,
    open: "Open the calculator with this GPU",
    h2Others: "Other GPUs",
  },

  hubs: {
    models: {
      title: "LLM VRAM Requirements by Model",
      description: (models) =>
        `GPU VRAM for ${models} open LLMs (Llama, Qwen, Gemma, DeepSeek, gpt-oss) at BF16 & INT4 — matching GPUs and fine-tuning memory.`,
      h1: "LLM VRAM requirements by model",
      lede: (models) =>
        `How much GPU memory ${models} popular open models need, computed from each one's own architecture: weights, KV cache and overhead at BF16 and INT4 for one user at 8k context. Each page breaks it down by precision and context, lists the GPUs that hold it and how many users fit, and adds fine-tuning memory.`,
      active: "active",
      thModel: "Model",
      thParams: "Parameters",
      thMaxContext: "Max context",
      note: "One user, FP16 KV cache and vLLM's overhead on one GPU; models with a shorter maximum context are shown at that maximum.",
      links: { size: "Size any Hugging Face model", byGpu: "Which LLMs fit on which GPU", memory: "How LLM memory works" },
    },
    gpus: {
      title: "Which LLMs Fit on Which GPU?",
      description:
        "Which open LLMs fit on RTX 4090/5090, H100, H200, B200, Apple Silicon, Strix Halo & DGX Spark at BF16, FP8 & INT4.",
      h1: "Which LLMs fit on which GPU",
      lede: ({ models, gpus }) =>
        `Which of ${models} popular open LLMs fit on ${gpus} GPUs people run them on — consumer and workstation cards, data-center GPUs, Apple Silicon and unified-memory AI PCs. Each page lists every model with its memory at BF16, FP8 and INT4, how many users fit and the longest context it can hold.`,
      thType: "Type",
      thUsable: "Usable",
      thBf16: "Models at BF16",
      thInt4: "Models at INT4",
      note: (models) =>
        `Out of ${models} models, at 8k context for one user. Discrete cards are budgeted at vLLM's default, all of their memory, unified-memory devices at the share their GPU can address, each with vLLM's overhead at its own defaults.`,
      links: { size: "Size a model on any GPU", byModel: "VRAM requirements by model", memory: "How LLM memory works" },
    },
    concepts: {
      title: "How LLM Memory Works: KV Cache, GQA, Quantization",
      description:
        "How LLM GPU memory works — KV cache, GQA/MLA attention, MoE, quantization & fine-tuning — with real models and computed figures.",
      h1: "How LLM memory works",
      lede: "Six guides to the mechanics behind LLM memory, speed and fine-tuning — KV cache, attention variants, quantization, prefill vs decode, MoE and LoRA/QLoRA. Every number is computed by the same engine as the calculator.",
      links: { calculator: "Open the calculator", byModel: "VRAM requirements by model", byGpu: "Which LLMs fit on which GPU" },
    },
  },

  concepts: {
    kvCache: {
      thModel: "Model",
      thLayers: "Layers",
      thShape: "KV heads × head dim",
      thPerToken: "Per token",
      attentionLink: "GQA, MQA and MLA",
      quantLink: "quantization and VRAM",
      text: (v) => ({
        title: "KV Cache Size: Formula and Examples",
        description: `LLM KV cache size: formula, ${v.ex} example, per-token figures, and how concurrency, FP8 and GQA shrink it.`,
        h1: "KV cache size: the formula, with real models",
        crumb: "KV cache",
        summary: "The formula, a worked example, per-token figures for popular models, and why concurrency multiplies it while weight quantization leaves it alone.",
        body: `<p class="lede">When a language model generates text, it keeps the keys and values it computed for every earlier token, in every layer, so it does not have to compute them again for the next one. That store is the KV cache. It is the part of GPU memory rules of thumb leave out, and at long context or with many users it outgrows the model's weights.</p>
<h2>The formula</h2>
<p>For each token, every layer stores one key vector and one value vector per key-value head:</p>
<pre><code>KV bytes per token = 2 × layers × key-value heads × head dimension × bytes per value
KV cache           = KV bytes per token × context length × concurrent sequences</code></pre>
<p>The 2 counts the key and the value. A value takes 2 bytes at FP16 or BF16 and 1 byte at FP8. Layers, key-value heads and head dimension are fixed by the architecture — <code>num_hidden_layers</code>, <code>num_key_value_heads</code> and <code>head_dim</code> in the model's config.json — which is why two models of the same size can need very different caches. Models with multi-head latent attention replace the middle of the formula; see ${v.attention}.</p>
<h2>A worked example: ${v.ex}</h2>
<p>${v.exLink} has ${v.layers} layers, ${v.kvHeads} key-value heads and a head dimension of ${v.headDim}. At FP16 that is 2 × ${v.layers} × ${v.kvHeads} × ${v.headDim} × 2 = ${v.perTokBytes} bytes, or ${v.perTok}, per token. One user at 8k tokens needs ${v.kv8k} of cache; at its full ${v.exMax}-token context, ${v.kvMax} — ${v.kvOverWeights ? `more than its ${v.weights} of BF16 weights` : `against ${v.weights} of BF16 weights`}.</p>
<p>Parameter count is not what decides it. ${v.peerLink} and ${v.exLink} are close in size — ${v.peerParams} and ${v.exParams} parameters — but ${v.ex} stores ${v.perTok} per token and ${v.peer} ${v.peerTok}, a ${v.ratio} difference that comes from layers and key-value heads.</p>
<h2>Per-token cache in popular models</h2>
${v.table}
<p class="note">FP16, one sequence. —: beyond the model's maximum context. DeepSeek V3 caches a compressed latent rather than per-head keys and values. Gemma 2 and gpt-oss are left out of this table: their sliding-window layers stop growing at the window, so their cost per token falls as the context grows. The calculator counts that layer by layer.</p>
<h2>Concurrency multiplies it</h2>
<p>Every concurrent sequence holds a cache of its own. On one ${v.h100}, with ${v.h100Usable} usable, ${v.ex} at BF16 leaves room for ${v.users[0]} users at 8k tokens each, ${v.users[1]} at 32k and ${v.users[2]} at 128k. The weights set the floor; the cache decides how many people fit above it.</p>
<h2>What shrinks it, and what does not</h2>
<ul class="plain">
<li><strong>Fewer key-value heads.</strong> Grouped-query and multi-query attention share key-value heads across query heads, and multi-head latent attention caches a compressed latent. This comes with the model you choose.</li>
<li><strong>An FP8 KV cache.</strong> One byte per value instead of two halves the cache. vLLM offers it as <code>--kv-cache-dtype fp8</code>; it can cost accuracy on long-context work, so validate it first.</li>
<li><strong>A lower context limit.</strong> The cache grows with every token a sequence holds, so capping sequence length — <code>--max-model-len</code> in vLLM — caps the worst case.</li>
<li><strong>Not weight quantization.</strong> INT4 or FP8 weights shrink the weights only; the cache keeps its own precision, so the saving narrows as context grows. See ${v.quant}.</li>
<li><strong>Paged attention and prefix caching</strong> use the cache better rather than making it smaller: memory is handed out in blocks as sequences grow instead of being reserved up front, and requests with the same prefix can share its blocks. LLMScale does not model that efficiency, so its figures are the full need.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">Size the KV cache for your model</a></li>
  <li>${v.attention}</li>
  <li><a href="${v.quantHref}">Quantization and VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM by model</a></li>
</ul>`,
      }),
    },
    attention: {
      thModel: "Model",
      thQueryHeads: "Query heads",
      thKvHeads: "KV heads",
      thAttention: "Attention",
      thPerToken: "Per token",
      thVsMha: "vs MHA",
      kvLink: "KV cache size",
      text: (v) => ({
        title: "GQA, MQA and MLA: Attention and KV Cache Size",
        description: `How MHA, MQA, GQA & MLA change LLM KV cache: ${v.gqaName} and ${v.mlaName} worked through across ${v.models} models.`,
        h1: "GQA, MQA and MLA: how attention decides the KV cache",
        crumb: "GQA, MQA and MLA",
        summary:
          "Four ways to arrange attention heads, why they change the cache by an order of magnitude, and how DeepSeek's latent attention takes the head count out of the formula.",
        body: `<p class="lede">Attention is where the KV cache comes from, and the way a model arranges its attention heads can change the cache by an order of magnitude at the same parameter count. Four arrangements cover today's open models.</p>
<h2>Multi-head attention (MHA)</h2>
<p>Every query head has key and value heads of its own, and the cache stores all of them: 2 × layers × heads × head dimension × bytes per token. It is the original Transformer design and the most expensive to cache. ${v.mha} still uses it — ${v.mhaHeads} heads over ${v.mhaLayers} layers, ${v.mhaTok} per token.</p>
<h2>Multi-query attention (MQA)</h2>
<p>All query heads share a single key head and a single value head (Shazeer, 2019, “Fast Transformer Decoding: One Write-Head is All You Need”). The cache shrinks by the full number of heads — the largest saving there is — but sharing one set of keys and values across every head can cost quality.</p>
<h2>Grouped-query attention (GQA)</h2>
<p>Query heads are split into groups, and each group shares one key-value head: more than one, fewer than the number of query heads. Ainslie et al. (2023) proposed it as the middle ground — quality close to multi-head attention, speed close to multi-query — and ${v.gqaCount} of the ${v.bundled} models LLMScale bundles use it. ${v.gqa} groups ${v.gqaHeads} query heads onto ${v.gqaKvHeads} key-value heads, so it caches ${v.gqaTok} per token where multi-head attention would need ${v.gqaMhaTok}: ${v.gqaRatio} less.</p>
<h2>Multi-head latent attention (MLA)</h2>
<p>DeepSeek-V2 took another route. Instead of keys and values per head, each layer caches one compressed latent vector per token, plus a small decoupled key that carries the rotary position encoding. The cache per token becomes <code>layers × (kv_lora_rank + qk_rope_head_dim) × bytes</code>, and the head count drops out. For its own dimensions, the DeepSeek-V2 paper (§2.1.3) puts that at the size of GQA with only 2.25 groups.</p>
<p>${v.mla} caches ${v.kvLoraRank} + ${v.ropeDim} = ${v.kvLoraRank + v.ropeDim} values per layer across ${v.mlaLayers} layers: ${v.mlaTok} per token, ${v.mlaRatio} less than the per-head formula gives. At 8k context that is ${v.mla8k} instead of ${v.perHead8k}. A calculator that applies the per-head formula to DeepSeek models overstates the cache by that factor; LLMScale switches formulas whenever a config carries both fields.</p>
<h2>Side by side</h2>
${v.table}
<p class="note">FP16. “vs MHA”: how many times more a multi-head version of the same model would cache.</p>
<h2>What it means when you choose a model</h2>
<ul class="plain">
<li><strong>Check the key-value heads before the parameter count.</strong> ${v.small} and ${v.big} differ by ${v.pct}% in parameters and by ${v.sizeRatio} in cache per token.</li>
<li><strong>The attention layout comes with the model.</strong> To shrink a served model's cache you have an FP8 KV cache, a shorter context or fewer sequences — see ${v.kv}.</li>
<li><strong>Tensor parallelism splits key-value heads across GPUs,</strong> so the calculator suggests GPU counts that divide them evenly.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">See a model's attention layout</a></li>
  <li><a href="${v.kvHref}">KV cache size</a></li>
  <li><a href="${v.quantHref}">Quantization and VRAM</a></li>
</ul>`,
      }),
    },
    quantization: {
      thPrecision: "Precision",
      thBytes: "Bytes / parameter",
      kvLink: "KV cache size",
      text: (v) => ({
        title: "LLM Quantization and VRAM: BF16, FP8, INT4",
        description:
          "LLM weight VRAM at BF16, FP8, INT8 & INT4 (8B–405B), AWQ/GPTQ/GGUF/MXFP4/NF4 explained, and why KV cache stays unchanged.",
        h1: "Quantization and VRAM: BF16, FP8, INT8 and INT4",
        crumb: "Quantization",
        summary: "Bytes per parameter from FP32 to INT4, the formats you will meet, why 4-bit is not exactly half a byte, and why it leaves the KV cache alone.",
        body: `<p class="lede">Quantization stores a model's weights in fewer bits. Weights are usually the largest part of GPU memory, so it is the first lever people reach for — but it shrinks only the weights, and every step down trades some accuracy.</p>
<h2>Bytes per parameter</h2>
<p>Weights take <code>parameters × bytes per parameter</code>. BF16 and FP16 are the reference — most models are released in one of them — and every other precision is a multiple of it.</p>
${v.table}
<p class="note">Weights only, before the KV cache and overhead. At FP8, INT8 and INT4 the embedding and the output layer stay at 16 bits.</p>
<h2>The formats you will meet</h2>
<ul class="plain">
<li><strong>BF16 and FP16</strong> — 16-bit floating point. BF16 keeps FP32's range with less precision, which is why training and most released checkpoints use it.</li>
<li><strong>FP8</strong> — 8-bit floating point, one byte per weight, supported in hardware by recent NVIDIA GPUs (Ada Lovelace, Hopper and later). Some models ship FP8 checkpoints.</li>
<li><strong>INT8</strong> — 8-bit integers with scaling factors, one byte per weight.</li>
<li><strong>AWQ and GPTQ</strong> — 4-bit, weight-only methods: weights are stored in 4 bits and computed at 16. They ship as safetensors and aim at GPU serving engines such as vLLM.</li>
<li><strong>GGUF</strong> — llama.cpp's file format, with quantization levels named by bits (Q4, Q5, Q8…), used on CPUs, Apple Silicon and consumer GPUs.</li>
<li><strong>NVFP4 and MXFP4</strong> — 4-bit floating-point formats with shared scales. gpt-oss ships its expert weights in MXFP4, which is how ${v.oss} fits on a single 80 GB GPU: ${v.ossNeed} at 8k context for one user, against ${v.h100Usable} usable on an ${v.h100}.</li>
<li><strong>NF4</strong> — QLoRA's 4-bit NormalFloat, for fine-tuning adapters on a frozen, quantized base model.</li>
</ul>
<h2>Why 4-bit is not exactly half a byte</h2>
<p>Real 4-bit formats also store their scaling factors — a 16-bit scale for every group of 128 weights in AWQ and GPTQ, an 8-bit scale for every block of 32 in MXFP4 — which comes to about 4.25 bits a weight, and they keep the embedding and the output layer at 16 bits. LLMScale counts both, so its 4-bit figure comes out well above half of BF16: Qwen2.5-7B lands within 2% of Qwen's own AWQ checkpoint, and Qwen3-8B at FP8 matches RedHat's FP8 checkpoint to the hundredth of a GiB. A checkpoint that already ships quantized is sized by its own files. QLoRA's NF4 with double quantization measures 4.127 bits, or 0.516 bytes, per parameter, and that is the figure the fine-tuning calculator uses.</p>
<h2>It does not shrink the KV cache</h2>
<p>The KV cache has a precision of its own, set by the serving engine rather than by the weights' format. Take ${v.long} with one user at 128k context: its weights take ${v.longBf16} at BF16 and ${v.longInt4} at INT4, while the KV cache stays at ${v.longKv} in FP16${v.kvOverInt4 ? " — more than the INT4 weights" : ""}. Storing the cache in FP8 is a separate choice that halves it; see ${v.kv}.</p>
<h2>Mixture-of-Experts models</h2>
<p>Every expert is quantized, and every expert still has to be in memory. ${v.moe} holds ${v.moeParams} parameters: ${v.moeBf16} of weights at BF16, ${v.moeInt4} at INT4. Its ${v.moeActive} active parameters decide how much work each token does, not how much memory the model takes.</p>
<h2>Choosing a precision</h2>
<ul class="plain">
<li><strong>Start from what fits.</strong> When a model outgrows a card, the calculator names the first lighter precision that fits it.</li>
<li><strong>Measure the cost.</strong> Each step down trades accuracy for memory, and how much depends on the model and the method; test on your own task before serving.</li>
<li><strong>Let a pre-quantized checkpoint speak for itself.</strong> LLMScale reads its precision from <code>quantization_config</code>, the repository name or the safetensors header, and vLLM loads AWQ, GPTQ and FP8 checkpoints without a <code>--quantization</code> flag.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">Compare precisions for your model</a></li>
  <li><a href="${v.kvHref}">KV cache size</a></li>
  <li><a href="${v.attentionHref}">GQA, MQA and MLA</a></li>
  <li><a href="${v.gpusHref}">Which LLMs fit on which GPU</a></li>
</ul>`,
      }),
    },
    prefillDecode: {
      thGpu: "GPU",
      thBw: "Bandwidth",
      thTflops: "BF16 TFLOPS",
      thPrefill: "2k prefill TTFT",
      thDecode1: "Decode (batch 1)",
      thDecode32: "Decode (batch 32 total)",
      text: (v) => ({
        title: "Prefill vs Decode: Compute and Memory in LLMs",
        description: `Why prompt prefill is compute-bound while token decode hits memory bandwidth — ${v.ex} on H100 vs unified memory.`,
        h1: "Prefill vs decode: why LLM inference has two bottlenecks",
        crumb: "Prefill vs decode",
        summary: "Why prompt reading tracks TFLOPS, why token generation tracks memory bandwidth, and how batching bridges the two.",
        body: `<p class="lede">Serving a language model runs in two distinct phases with opposite hardware limits. Prefill reads the whole prompt in parallel and saturates tensor cores; decode generates one token at a time and spends almost every millisecond waiting on memory bandwidth.</p>
<h2>Phase 1 · Prefill (compute-bound)</h2>
<p>When a prompt arrives, every prompt token passes through the weights together as a dense matrix-matrix multiply (GEMM). Reading the weights once serves hundreds or thousands of tokens, so arithmetic intensity (FLOPs per byte read) rises far above the GPU's ridge point — roughly ${v.h100Ridge} FLOPs/byte on an ${v.h100} (${v.h100Tflops} BF16 TFLOPS over ${v.h100Bw}). For ${v.exLink} in BF16, a 2,048-token prompt finishes prefill in ${v.h100PrefillMs}.</p>
<h2>Phase 2 · Decode (memory-bandwidth bound)</h2>
<p>Generating output is sequential: each new token depends on the one before it. At batch 1, the GPU streams every active weight plus the KV cache from memory just to run a matrix-vector multiply for one token, landing near 1–2 FLOPs/byte. That puts ${v.ex} at ${v.h100Decode1} on an ${v.h100} (${v.h100Bw}), versus ${v.sparkDecode1} on ${v.spark} (${v.sparkBw}) — a ${v.speedRatio} gap set by bandwidth, not capacity.</p>
<pre><code>Prefill FLOPs  ≈ 2 × active_params × prompt_tokens + attention_flops
Decode step ms ≈ (active_weight_bytes / (BW × 0.92)) + (kv_bytes / (BW × 0.75)) + layer_floor</code></pre>
<h2>Why batching scales throughput</h2>
<p>Serving 32 users at once reads the model weights once per step and shares them across all 32 tokens. Total throughput rises almost linearly until arithmetic intensity catches up to the GPU's compute ceiling: on ${v.h100}, ${v.ex} climbs from ${v.h100Decode1} at batch 1 to ${v.h100Decode32} total at batch 32.</p>
<h2>Five GPUs side by side (${v.ex}, BF16)</h2>
${v.table}
<p class="note">2,048-token prompt, FP16 KV cache, dense tensor TFLOPS (no structured sparsity). Estimates follow LLMScale's calibrated bandwidth efficiency (0.92 weights, 0.75 KV) and per-layer CUDA-graph floor.</p>
<ul class="links">
  <li><a class="primary" href="${v.planHref}">Plan GPUs for your latency target</a></li>
  <li><a href="${v.learnHref}">Try the live Prefill vs Decode lab</a></li>
  <li><a href="${v.kvHref}">KV cache size</a></li>
  <li><a href="${v.gpusHref}">Compare GPU memory and bandwidth</a></li>
</ul>`,
      }),
    },
    moe: {
      thModel: "Model",
      thParams: "Total / Active",
      thExperts: "Experts (k / E)",
      thBf16: "BF16 weights",
      thInt4: "INT4 weights",
      thTouched32: "Touched at batch 32",
      text: (v) => ({
        title: "Mixture of Experts (MoE): VRAM vs Active Params",
        description: `Why MoE models like ${v.moe} need VRAM for all experts while decoding like a small model — and why large batches touch nearly every expert.`,
        h1: "Mixture of Experts (MoE): why VRAM tracks total params while speed tracks active",
        crumb: "Mixture of Experts",
        summary: "Why all experts stay resident in VRAM, why single-user decode is fast, and how batch size drives active weight reads back toward 100%.",
        body: `<p class="lede">A Mixture-of-Experts Transformer replaces each layer's single dense feed-forward network with dozens or hundreds of smaller expert MLPs and a learned router. Every token only passes through a handful of experts — cutting compute per token, not memory footprint.</p>
<h2>All experts must stay in VRAM</h2>
<p>Because the router picks different experts for every token in every layer, serving engines keep every expert resident in GPU memory. ${v.moeLink} has ${v.moeTotal} total parameters (${v.moeActive} active per token, routing ${v.moePerTok} of ${v.moeExperts} experts per layer). Its BF16 weights take ${v.moeBf16} — nearly identical to the dense ${v.denseLink} at ${v.denseBf16}.</p>
<h2>Fast at batch 1, dense-like at high batch</h2>
<p>For a single request on an ${v.h100}, ${v.moe} reads only ${v.moeRead1} of weights per decode step (${v.moeTouched1} of its routed experts) and runs at ${v.moeTok1}, compared to ${v.denseTok1} for dense ${v.dense}. As concurrent tokens grow, each token picks its own experts independently; the expected fraction of routed experts touched in one batch of <em>n</em> tokens is:</p>
<pre><code>P(expert touched by batch n) = 1 − (1 − k / E)^n</code></pre>
<p>For ${v.moe} (k=${v.moePerTok}, E=${v.moeExperts}), a single token touches ${v.moeTouched1} of routed experts, batch 16 touches ${v.moeTouched16}, and batch 32 touches ${v.moeTouched32} — pushing the per-step weight read from ${v.moeRead1} up to ${v.moeRead32}. Sizing MoE throughput from the batch-1 active count alone overstates high-concurrency speed.</p>
<h2>Popular MoE models side by side</h2>
${v.table}
<p class="note">Weights only, before KV cache and overhead. Models that ship quantized (such as gpt-oss MXFP4) are sized from their shipped checkpoint at their native precision.</p>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">Inspect MoE parameter breakdown</a></li>
  <li><a href="${v.learnHref}">Explore MoE batch routing interactively</a></li>
  <li><a href="${v.quantHref}">Quantization and VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM by model</a></li>
</ul>`,
      }),
    },
    fineTuning: {
      thModel: "Model",
      thFull: "Full (BF16)",
      thLora: "LoRA (r=16)",
      thQlora: "QLoRA (r=16)",
      thTrainable: "Trainable (r=16)",
      text: (v) => ({
        title: "Full Fine-Tuning vs LoRA vs QLoRA: VRAM Guide",
        description: `Why full fine-tuning needs 16 bytes per parameter, how LoRA and QLoRA cut optimizer state, and why activations still scale with sequence length.`,
        h1: "Full fine-tuning, LoRA and QLoRA: where training VRAM goes",
        crumb: "LoRA & QLoRA",
        summary: "The ZeRO 16-byte identity for mixed-precision Adam, how low-rank adapters and NF4 double quantization cut it, and why activations do not disappear.",
        body: `<p class="lede">Inference holds weights and a KV cache. Fine-tuning drops the KV cache but adds gradients, optimizer state and saved activations — which is why a model that fits one 24 GB card for serving can need more than 100 GB to fully fine-tune.</p>
<h2>Full fine-tuning: 16 bytes per parameter</h2>
<p>Standard mixed-precision Adam (the ZeRO paper, Rajbhandari et al., 2020, arXiv:1910.02054) keeps four copies of every trainable parameter: 2 bytes for BF16 weights, 2 bytes for BF16 gradients, and 12 bytes for Adam's FP32 master weights plus first and second moments (4 + 4 + 4). With gradient checkpointing at 2,048 tokens and batch 1, ${v.ex8Link} takes ${v.full8} and ${v.ex70Link} takes ${v.full70}.</p>
<pre><code>Full mixed-precision Adam = 2Ψ (weights) + 2Ψ (grads) + 12Ψ (FP32 master + m + v) = 16Ψ bytes
LoRA adapter params       = Σ r × (d_in + d_out) over targeted linear projections</code></pre>
<h2>LoRA and QLoRA</h2>
<p>LoRA (Hu et al., 2021) freezes the base weights and trains small rank-<em>r</em> adapter matrices. On ${v.ex8} with rank 16 on all linear projections, only ${v.lora8Trainable} of parameters receive gradients and Adam state, dropping total memory from ${v.full8} to ${v.lora8}. QLoRA (Dettmers et al., 2023, arXiv:2305.14314) also quantizes the frozen base to 4-bit NormalFloat with double quantization (4.127 bits ≈ 0.516 bytes/param, keeping embeddings and lm_head in BF16), cutting ${v.ex8} to ${v.qlora8} and ${v.ex70} from ${v.full70} to ${v.qlora70}.</p>
<h2>What LoRA does not shrink: activations and logits</h2>
<p>Gradients must still flow back through every frozen layer, so LoRA does not shrink activation memory (Korthikanti et al., 2022). On ${v.ex8} at 2,048 tokens, LoRA activations take ${v.actNoCkpt8} without gradient checkpointing versus ${v.actCkpt8} with it — and ${v.logits8} of that is the FP32 cross-entropy logits tensor <code>[batch, seq, vocab]</code> unless chunked cross-entropy (Liger / Unsloth) is enabled.</p>
<h2>Full vs LoRA vs QLoRA across model sizes</h2>
${v.table}
<p class="note">Batch 1, sequence length 2,048, gradient checkpointing on, LoRA rank 16 on all linear projections, flash-attention assumed, 1.5 GiB CUDA overhead.</p>
<ul class="links">
  <li><a class="primary" href="${v.trainHref}">Size fine-tuning memory for your model</a></li>
  <li><a href="${v.learnHref}">Explore the LLM Inference Lab</a></li>
  <li><a href="${v.quantHref}">Quantization and VRAM</a></li>
  <li><a href="${v.gpusHref}">VRAM by GPU</a></li>
</ul>`,
      }),
    },
  },
};

export default en;
