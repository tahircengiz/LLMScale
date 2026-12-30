// Builds the methodology page, in English and Turkish: the formulas the engine
// uses, what they were fitted to, how far they land from what was measured, and
// what is still an estimate.
//
//   node scripts/genMethod.ts [outDir=dist]
//
// Runs after genPages.ts (see "build" in package.json), on the guides' page frame.
// Every comparison comes from measured.ts and every constant from the engine, so
// the page changes with them; scripts/test-method.ts holds what the prose claims.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { QUANT_BITS } from "../src/lib/calc.ts";
import { DEFAULT_LANG, LANG_META, FEED_LANGS, type Lang } from "../src/lib/langs.ts";
import { COMM_GIB, CONTEXT_GIB, MARGIN_FLOOR_GIB, MARGIN_FRACTION, OVERHEAD_RULES, FORWARD_BYTES, RUNTIME_GIB, SAMPLER_BYTES, VISION_BYTES, VLLM_UTIL_ESTIMATED } from "../src/lib/overhead.ts";
import { ALLREDUCE_MS, BANDWIDTH_EFFICIENCY, COMPUTE_EFFICIENCY, CONSUMER_COMPUTE_EFFICIENCY, CONSUMER_LAYER_MS, KV_EFFICIENCY, LAYER_MS, REQUEST_MS } from "../src/lib/perf.ts";
import { CONCEPT_FILES, METHODOLOGY_FILE } from "../src/lib/staticPages.ts";
import { loadFeed } from "./feedData.ts";
import { modifiedDate } from "./lastModified.ts";
import { FIXTURES, off, PUBLISHED, PUBLISHED_TTFT, RTX, STARTUPS, STRIX, within, worst, type Timing } from "./measured.ts";
import { createShell, dec, esc, int, readSite, words } from "./shell.ts";
import { AUTHOR, defaultImage, publisher, webSite } from "./siteHead.ts";

const outDir = process.argv[2] ?? "dist";
const { href, url, page } = createShell(readSite(outDir), { feed: loadFeed().length > 0, modified: modifiedDate("scripts/genMethod.ts", FIXTURES) });

type MethodLang = (typeof FEED_LANGS)[number];
const REPO = "https://github.com/tahircengiz/LLMScale";
const blob = (path: string) => `${REPO}/blob/main/${path}`;
const LABEL: Record<string, string> = { bf16: "BF16", fp8: "FP8", int4: "INT4" };

// ── what the comparisons add up to ────────────────────────────────────────────
const isMoe = (t: Timing) => t.moe;
const isDense = (t: Timing) => !t.moe;
const measured = (x: { ours: number; vllm: number }) => ({ ours: x.ours, measured: x.vllm });
const requests = STARTUPS.flatMap((s) => (s.requests ? [measured(s.requests)] : []));
const checks = PUBLISHED.filter((p) => !p.fitted).map((p) => ({ ours: p.ours, measured: p.published }));
const fits = PUBLISHED.filter((p) => p.fitted).map((p) => ({ ours: p.ours, measured: p.published }));
const SUM = {
  startups: STARTUPS.length,
  overheadGiB: Math.max(...STARTUPS.map((s) => Math.abs(s.overhead.ours - s.overhead.vllm))),
  weights: worst(STARTUPS.map((s) => measured(s.weights))),
  requestRuns: requests.length,
  requests: worst(requests),
  decode: RTX.decode.length,
  decodeWithin10: within(RTX.decode, 0.1),
  decodeModels: new Set(RTX.decode.map((t) => t.model)).size,
  decodeDense: worst(RTX.decode.filter(isDense)),
  decodeMoe: worst(RTX.decode.filter(isMoe)),
  ttftDense: worst(RTX.ttft.filter(isDense)),
  ttftMoe: worst(RTX.ttft.filter(isMoe)),
  checks: checks.length,
  checksWithin15: within(checks, 0.15),
  checksWorst: worst(checks),
  fits: fits.length,
  fitsWorst: worst(fits),
  prompts: PUBLISHED_TTFT.length,
  promptsWorst: worst(PUBLISHED_TTFT.map((p) => ({ ours: p.ours, measured: p.published }))),
};

// ── formatting ────────────────────────────────────────────────────────────────
const n2 = (lang: Lang, n: number) => dec(lang, n.toFixed(2));
const ms = (lang: Lang, n: number) => dec(lang, n >= 100 ? n.toFixed(0) : n.toFixed(1));
/** A share as people write it: 21%, and in Turkish %21. */
const pct = (lang: Lang, share: number) => new Intl.NumberFormat(LANG_META[lang].intl, { style: "percent", maximumFractionDigits: 0 }).format(share);
const signed = (lang: Lang, share: number) => {
  const r = Math.round(share * 100);
  return r === 0 ? pct(lang, 0) : `${r > 0 ? "+" : "−"}${pct(lang, Math.abs(r) / 100)}`;
};
const signedGiB = (lang: Lang, g: number) => {
  const s = Math.abs(g).toFixed(2);
  return s === "0.00" ? n2(lang, 0) : `${g > 0 ? "+" : "−"}${dec(lang, s)}`;
};
const link = (to: string, text: string) => `<a href="${esc(to)}"${to.startsWith("https://") ? ' rel="noreferrer"' : ""}>${text}</a>`;
const table = (head: string[], rows: string[][]) => `<div class="scroll"><table>
<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
<tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("\n")}</tbody>
</table></div>`;
const list = (items: string[]) => `<ul class="plain">\n${items.map((i) => `<li>${i}</li>`).join("\n")}\n</ul>`;

/** Each measured model's decode, at one request and at the most measured. */
function decodeRows(lang: MethodLang, decode: Timing[], ttft: Timing[]): string[][] {
  return [...new Set(decode.map((t) => t.model))].map((model) => {
    const d = decode.filter((t) => t.model === model);
    const p = ttft.filter((t) => t.model === model);
    const one = d[0];
    const most = d[d.length - 1];
    const furthest = (ts: Timing[]) => ts.reduce((a, b) => (Math.abs(off(b.ours, b.measured)) > Math.abs(off(a.ours, a.measured)) ? b : a));
    const pair = (t: Timing) => `${ms(lang, t.ours)} / ${ms(lang, t.measured)}`;
    const miss = (ts: Timing[]) => { const w = furthest(ts); return signed(lang, off(w.ours, w.measured)); };
    return [`${esc(model)}<small>${LABEL[one.dtype]}${one.moe ? " · MoE" : ""}</small>`, pair(one), `${pair(most)} <small>× ${most.n}</small>`, miss(d), miss(p)];
  });
}
const startupRows = (lang: MethodLang, noVision: string) => STARTUPS.map((s) => [
  `${esc(s.model)}<small>${LABEL[s.dtype]}${s.skip ? ` · ${noVision}` : ""}</small>`,
  `${n2(lang, s.weights.ours)} / ${n2(lang, s.weights.vllm)}`,
  `${n2(lang, s.overhead.ours)} / ${n2(lang, s.overhead.vllm)}`,
  signedGiB(lang, s.overhead.ours - s.overhead.vllm),
  `${int(lang, s.tokens)} / ${int(lang, s.seqs)}`,
]);
const publishedRows = (lang: MethodLang, fitted: string, check: string) => PUBLISHED.map((p) => [
  `${esc(p.model)}<small>${LABEL[p.dtype]}</small>`,
  `${esc(p.gpus)}<small>${link(p.url, esc(p.engine))}</small>`,
  `${ms(lang, p.ours)} / ${ms(lang, p.published)}`,
  signed(lang, off(p.ours, p.published)),
  p.fitted ? fitted : check,
]);
const promptRows = (lang: MethodLang, fitted: string, check: string) => PUBLISHED_TTFT.map((p) => [
  `${esc(p.gpu)}<small>${LABEL[p.dtype]}</small>`,
  int(lang, p.tokens),
  `${ms(lang, p.ours)} / ${ms(lang, p.published)}`,
  signed(lang, off(p.ours, p.published)),
  p.fitted ? fitted : check,
]);

const F = {
  weights: `params × bytes`,
  kv: `2 × layers × kv_heads × head_dim × bytes × context × requests`,
  mla: `layers × (kv_lora_rank + qk_rope_head_dim) × bytes × context × requests`,
  decode: (lang: Lang) => `max(weights ÷ (bandwidth × ${dec(lang, String(BANDWIDTH_EFFICIENCY))}) + kv ÷ (bandwidth × ${dec(lang, String(KV_EFFICIENCY))}), FLOPs ÷ (TFLOPS × e)) + layers × c`,
  ttft: (lang: Lang) => `max(prompt FLOPs ÷ (TFLOPS × e), weights ÷ (bandwidth × ${dec(lang, String(BANDWIDTH_EFFICIENCY))})) + layers × c + ${REQUEST_MS} ms`,
};
const code = (s: string) => `<code>${esc(s)}</code>`;
const T4070 = "RTX 4070 Ti 12 GB";

interface Text { title: string; description: string; h1: string; crumb: string; body: string }

const TEXT: Record<MethodLang, () => Text> = {
  en: () => {
    const l = "en";
    const p = (s: number) => pct(l, s);
    const guide = (k: keyof typeof CONCEPT_FILES, text: string) => link(href(l, CONCEPT_FILES[k]), text);
    return {
      title: "How LLMScale calculates VRAM and speed",
      description: `The formulas behind LLMScale, compared with ${SUM.startups} vLLM startups, ${SUM.decode} measured decode speeds and published GPU figures, with the misses and the untested parts.`,
      h1: "How LLMScale calculates, and how far off it is",
      crumb: "Methodology",
      body: `<p class="lede">LLMScale estimates how much GPU memory a language model needs and how fast it will answer. This page gives the formulas, compares them with real vLLM runs and published figures, and lists what has not been tested. The misses are shown with the hits.</p>
<div class="answer">
<p class="cap">In short</p>
${list([
  `<strong>Memory:</strong> in ${SUM.startups} vLLM startups on one ${T4070}, the overhead estimate landed within ${n2(l, SUM.overheadGiB)} GiB of what vLLM used, and the weights within ${p(SUM.weights)}.`,
  `<strong>Speed on that card:</strong> ${SUM.decodeWithin10} of ${SUM.decode} decode measurements were within 10%. The furthest, a Mixture-of-Experts model, was ${p(SUM.decodeMoe)} off.`,
  `<strong>Speed elsewhere:</strong> of ${SUM.checks} published figures the engine was not fitted to, ${SUM.checksWithin15} are within 15% and the worst is ${p(SUM.checksWorst)} off.`,
  `<strong>Not tested by us:</strong> datacenter GPUs, several GPUs at once, and engines other than vLLM.`,
])}
</div>

<h2>The formulas</h2>
<p>Everything is computed from the model's own <code>config.json</code> and the GPU's published memory, bandwidth and tensor throughput.</p>
${table(["Part", "Formula"], [
  ["Weights", code(F.weights)],
  ["KV cache", code(F.kv)],
  ["KV cache, MLA models", code(F.mla)],
  ["One decode step", code(F.decode(l))],
  ["Time to first token", code(F.ttft(l))],
])}
${list([
  `<strong>Weights.</strong> A checkpoint that ships quantized is sized by its own files. Otherwise BF16 is 2 bytes a parameter, FP8 is 1, and INT4 is ${QUANT_BITS.int4} bits with its scales, with the embedding and output layer kept at 16 bits. See ${guide("quantization", "quantization")}.`,
  `<strong>KV cache.</strong> It is counted layer by layer: sliding-window layers stop at their window, and Mamba or linear-attention layers hold a fixed state. vLLM's own padding is included. See ${guide("kvCache", "the KV cache")} and ${guide("attention", "GQA, MQA and MLA")}.`,
  `<strong>Overhead.</strong> Each GPU pays for three things: a runtime part (${dec(l, String(RUNTIME_GIB))} GiB plus ${SAMPLER_BYTES} bytes per sequence per vocabulary entry), the peak of vLLM's profiling pass and the CUDA graphs. The peak is the largest of the sampler (${OVERHEAD_RULES.logitBytes} bytes per sequence per vocabulary entry on NVIDIA cards), the feed-forward block (${FORWARD_BYTES} bytes per batched token per unit of its width) and a vision encoder (${VISION_BYTES} bytes per patch per unit of its width). Splitting a model across GPUs adds ${dec(l, String(COMM_GIB))} GiB on each.`,
  `<strong>Memory budget.</strong> Since version 0.34 vLLM may fill the whole graphics card, and sizes the KV cache from the memory it measures after warmup. It leaves free the CUDA context, for which we count ${dec(l, String(CONTEXT_GIB))} GiB, and a margin of ${p(MARGIN_FRACTION)} of a step's peak, at least ${MARGIN_FLOOR_GIB.cuda} GiB (${MARGIN_FLOOR_GIB.rocm} on ROCm). Our startups confirmed the margin. The context comes from published logs of an H100, an H200 and an L40S; our own card, which runs under WSL2, showed 0.19 GiB. On Strix Halo and DGX Spark we plan with ${p(VLLM_UTIL_ESTIMATED)} of what the GPU reports, because the operating system uses the same memory. A Mac is limited to the share its GPU can address.`,
  `<strong>Decode.</strong> Each step reads the active weights and the KV cache from memory, so bandwidth usually sets the pace. Across GPUs, every layer adds two all-reduces of ${dec(l, String(ALLREDUCE_MS))} ms on NVLink, and more over PCIe. See ${guide("prefillDecode", "prefill and decode")}.`,
  `<strong>The share <code>e</code>.</strong> This is how much of the rated tensor throughput is reached: ${p(CONSUMER_COMPUTE_EFFICIENCY)} on GeForce cards, measured, and ${p(COMPUTE_EFFICIENCY)} on most others, an estimate.`,
  `<strong>The layer cost <code>c</code>.</strong> This is what a step costs per layer beyond its reads: ${dec(l, String(CONSUMER_LAYER_MS))} ms on GeForce cards, measured with vLLM 0.36.0, and ${dec(l, String(LAYER_MS))} ms on most others, which fits the published datacenter figures better.`,
])}

<h2>Memory: estimate against vLLM</h2>
<p>We started vLLM (version 0.36.0) ${SUM.startups} times on an ${T4070} in December 2026 and read the startup logs. The overhead leaves out the CUDA context on both sides. Each cell shows the estimate first, then vLLM's figure, in GiB.</p>
${table(["Model", "Weights", "Overhead", "Overhead difference", "Batch tokens / sequences"], startupRows(l, "vision profiling off"))}
<p class="note">Estimate / vLLM. Batch tokens and sequences are <code>max_num_batched_tokens</code> and <code>max_num_seqs</code>.</p>
<p>The largest miss on weights is Gemma 3 1B, where vLLM loaded more than we count. In the ${SUM.requestRuns} startups whose log states how many full-length requests fit, dividing vLLM's own cache space by our KV size gave the same number to within ${dec(l, (SUM.requests * 100).toFixed(1))}%.</p>

<h2>Speed: estimate against vLLM</h2>
<p>On the same card we timed ${SUM.decodeModels} models through <code>vllm serve</code>. Decode is the time between tokens in milliseconds, with 128-token prompts and 129 generated tokens, for one request and for the most we ran at once. The last two columns give the largest miss over every load we measured. A plus sign means the estimate was too slow, a minus sign too fast.</p>
${table(["Model", "1 request, ms", "Most requests, ms", "Decode miss", "First-token miss"], decodeRows(l, RTX.decode, RTX.ttft))}
<p class="note">Estimate / measured. First-token times are for one request alone, with prompts of 64 to 4,096 tokens.</p>
<p>Dense models stay within ${p(SUM.decodeDense)} on decode and ${p(SUM.ttftDense)} on the first token. MoE models are harder: up to ${p(SUM.decodeMoe)} on decode, where the estimate is too slow for 4 to 32 requests at once, and ${p(SUM.ttftMoe)} on the first token, where it is usually too optimistic.</p>

<h3>Strix Halo</h3>
<p>We also timed two models on a Ryzen AI Max+ 395 with vLLM's ROCm build. That machine has constants of its own, set from these runs. A single request is close; with more requests at once, or a short prompt, the real speed can be less than half the estimate. Read its figures as an upper bound.</p>
${table(["Model", "1 request, ms", "Most requests, ms", "Decode miss", "First-token miss"], decodeRows(l, STRIX.decode, STRIX.ttft))}
<p class="note">Estimate / measured.</p>

<h2>Published figures from others</h2>
<p>For hardware we do not own, we compare with figures vendors and the llama.cpp project published for one request. Rows marked “fitted” set the cost of splitting a model across GPUs, so agreement there is expected. Rows marked “check” played no part in the constants.</p>
${table(["Model", "GPU and source", "ms per token", "Difference", "Role"], publishedRows(l, "fitted", "check"))}
<p class="note">Estimate / published. More figures, with links and caveats, are in the ${link(blob("docs/audit-2026-10-15/hiz-kaynaklari.md"), "collected sources")}.</p>
<p>Two rows need a comment. NVIDIA's BF16 figure for the H200 is slower than its own figure for the H100, although the H200 has more bandwidth, so the setups probably differ. gpt-oss-120b on eight B200s runs well ahead of our estimate, so treat that kind of setup as underestimated here.</p>
<p>The time to first token, for Llama 3.1 8B in ${link(PUBLISHED_TTFT[0].url, "NVIDIA's NIM benchmarks")}, is at most ${p(SUM.promptsWorst)} off:</p>
${table(["GPU", "Prompt tokens", "First token, ms", "Difference", "Role"], promptRows(l, "fitted", "check"))}

<h2>What this does and does not prove</h2>
<p>The overhead and speed constants were fitted to the same ${T4070} runs shown above. Those tables show that the formulas describe that card well. They are not independent proof for another one. The independent evidence is the “check” rows and these published results, which the automated tests also hold the engine to:</p>
${list([
  `${link("https://arxiv.org/abs/1910.02054", "ZeRO")}: 16 bytes per parameter for mixed-precision training with Adam.`,
  `${link("https://arxiv.org/abs/2305.14314", "QLoRA")}: a 65B model fine-tuned on one 48 GB GPU.`,
  `${link("https://arxiv.org/abs/2405.04434", "DeepSeek-V2")}: the size of the MLA cache.`,
  `${link("https://arxiv.org/abs/2508.10925", "gpt-oss")}: the 120B model running on one 80 GB GPU.`,
])}

<h2>Known limits</h2>
${list([
  `<strong>Datacenter GPUs were not measured by us.</strong> Their ${p(COMPUTE_EFFICIENCY)} tensor efficiency is an estimate, supported only by the published first-token figures above.`,
  `<strong>Several GPUs were not measured by us.</strong> The ${dec(l, String(COMM_GIB))} GiB of communication buffers is an estimate. For large MoE models split across many GPUs, published logs show vLLM using more than we count, so leave extra room.`,
  `<strong>Queueing is not in the first-token time.</strong> It is the time for one request on an idle server.`,
  `<strong>Only vLLM's memory use is modelled.</strong> llama.cpp, TGI, SGLang and others reserve memory differently.`,
  `<strong>Versions change.</strong> The cache layout and the memory budget follow the source of vLLM 0.36.0. The overhead constants and the GeForce speeds were measured with that version. Between 0.31.0 and 0.36.0 each step on our card became about 1 ms shorter and the sampler's memory grew, so another release can use more or less. The graphics driver changed between the two as well.`,
])}
<p>Use the results to choose hardware and to plan a test. Before you buy or go live, run your own model on the real machine.</p>

<h2>Check it yourself</h2>
<p>The engine, the startup logs, the timings and the tests are public. The tables on this page are recomputed from them on every build.</p>
<ul class="links"><li>${link(`${REPO}/tree/main/${FIXTURES}`, "vLLM logs and timings")}</li><li>${link(blob("docs/olcum-vllm-0.36-2026-12-30.md"), "How we measured")}</li><li>${link(`${REPO}/tree/main/src/lib`, "Engine source")}</li><li>${link(`${REPO}/issues`, "Report a wrong number")}</li></ul>
<p class="note">If your vLLM startup log disagrees with the calculator, please open an issue with the log. It can become another test.</p>

<h2>Who makes it</h2>
<p>LLMScale is built and maintained by Tahir Ali Cengiz (${link("https://github.com/tahircengiz", "GitHub")}, ${link("https://tr.linkedin.com/in/tahircengiz", "LinkedIn")}). The code is open source under AGPL-3.0. Data, calculations and translations are AI-assisted and may contain errors, which is why the measurements and tests are published next to the results.</p>
<ul class="links"><li><a class="primary" href="${href(l)}">Open the calculator</a></li></ul>`,
    };
  },
  tr: () => {
    const l = "tr";
    const p = (s: number) => pct(l, s);
    const guide = (k: keyof typeof CONCEPT_FILES, text: string) => link(href(l, CONCEPT_FILES[k]), text);
    return {
      title: "LLMScale VRAM ve hızı nasıl hesaplıyor",
      description: `LLMScale'in formülleri; ${SUM.startups} vLLM açılışı, ${SUM.decode} hız ölçümü ve yayınlanmış GPU rakamlarıyla karşılaştırma. Sapmalar ve sınanmamış kısımlar da burada.`,
      h1: "LLMScale nasıl hesaplıyor ve ne kadar sapıyor",
      crumb: "Yöntem",
      body: `<p class="lede">LLMScale bir dil modelinin ne kadar GPU belleği istediğini ve ne hızda cevap vereceğini tahmin eder. Bu sayfada formüller, gerçek vLLM çalıştırmaları ve yayınlanmış rakamlarla karşılaştırma ve henüz sınanmamış kısımlar var. Tutan sonuçlar kadar sapanlar da gösteriliyor.</p>
<div class="answer">
<p class="cap">Kısaca</p>
${list([
  `<strong>Bellek:</strong> tek bir ${T4070} üzerinde ${SUM.startups} vLLM açılışında ek yük tahmini, vLLM'in kullandığından en çok ${n2(l, SUM.overheadGiB)} GiB saptı; ağırlıklarda en büyük sapma ${p(SUM.weights)}.`,
  `<strong>O karttaki hız:</strong> ${SUM.decode} decode ölçümünün ${SUM.decodeWithin10} tanesi ${p(0.1)} içinde. En uzağı bir Mixture-of-Experts modeli, sapması ${p(SUM.decodeMoe)}.`,
  `<strong>Başka donanımda hız:</strong> sabitlerin ayarlanmasında kullanılmayan ${SUM.checks} yayınlanmış rakamın ${SUM.checksWithin15} tanesi ${p(0.15)} içinde; en kötü sapma ${p(SUM.checksWorst)}.`,
  `<strong>Bizim ölçmediklerimiz:</strong> veri merkezi GPU'ları, birden çok GPU ve vLLM dışındaki motorlar.`,
])}
</div>

<h2>Formüller</h2>
<p>Her şey modelin kendi <code>config.json</code> dosyasından ve GPU'nun yayınlanmış bellek, bant genişliği ve tensor hızı değerlerinden hesaplanır.</p>
${table(["Parça", "Formül"], [
  ["Ağırlıklar", code(F.weights)],
  ["KV cache", code(F.kv)],
  ["KV cache, MLA modelleri", code(F.mla)],
  ["Bir decode adımı", code(F.decode(l))],
  ["İlk token süresi", code(F.ttft(l))],
])}
${list([
  `<strong>Ağırlıklar.</strong> Quantize yayımlanan bir checkpoint kendi dosyalarının boyutuyla sayılır. Diğerlerinde parametre başına BF16 2 bayt, FP8 1 bayt, INT4 ise ölçek değerleriyle birlikte ${dec(l, String(QUANT_BITS.int4))} bittir; embedding ve çıkış katmanı 16 bit kalır. Bkz. ${guide("quantization", "quantization")}.`,
  `<strong>KV cache.</strong> Katman katman sayılır: sliding-window katmanları pencerelerinde durur, Mamba ve linear-attention katmanları sabit bir durum tutar. vLLM'in kendi dolgusu da dahildir. Bkz. ${guide("kvCache", "KV cache")} ve ${guide("attention", "GQA, MQA ve MLA")}.`,
  `<strong>Ek yük.</strong> Her GPU üç şey için yer ayırır: çalışma zamanı (${dec(l, String(RUNTIME_GIB))} GiB, ayrıca her dizi için sözlük girdisi başına ${SAMPLER_BYTES} bayt), vLLM'in profil geçişinin tepe noktası ve CUDA graph'ları. Tepe noktasını şunların en büyüğü belirler: örnekleyici (NVIDIA kartlarda her dizi için sözlük girdisi başına ${OVERHEAD_RULES.logitBytes} bayt), feed-forward bloğu (batch'teki token başına, genişliğinin her birimi için ${FORWARD_BYTES} bayt) ve varsa görüntü kodlayıcı (patch başına, genişliğinin her birimi için ${VISION_BYTES} bayt). Model GPU'lara bölününce her birine ${dec(l, String(COMM_GIB))} GiB daha eklenir.`,
  `<strong>Bellek bütçesi.</strong> 0.34 sürümünden beri vLLM ekran kartının tamamını doldurabilir ve KV cache'i ısınmadan sonra ölçtüğü belleğe göre boyutlandırır. CUDA context'ini (bunun için ${dec(l, String(CONTEXT_GIB))} GiB sayıyoruz) ve bir adımın tepe kullanımının ${p(MARGIN_FRACTION)} oranında, en az ${MARGIN_FLOOR_GIB.cuda} GiB (ROCm'da ${MARGIN_FLOOR_GIB.rocm}) bir payı boş bırakır. Payı kendi açılışlarımızda doğruladık. Context değeri H100, H200 ve L40S'in yayınlanmış loglarından geliyor; WSL2 altında çalışan kendi kartımızda 0,19 GiB ölçtük. Strix Halo ve DGX Spark'ta GPU'nun bildirdiği belleğin ${p(VLLM_UTIL_ESTIMATED)} oranındaki kısmıyla planlıyoruz, çünkü işletim sistemi aynı belleği kullanır. Mac'te sınır, GPU'nun erişebildiği paydır.`,
  `<strong>Decode.</strong> Her adım aktif ağırlıkları ve KV cache'i bellekten okur; hızı çoğunlukla bant genişliği belirler. Birden çok GPU'da her katman, NVLink üzerinde ${dec(l, String(ALLREDUCE_MS))} ms süren iki all-reduce ekler; PCIe'de bu süre daha uzundur. Bkz. ${guide("prefillDecode", "prefill ve decode")}.`,
  `<strong><code>e</code> payı.</strong> Kâğıt üzerindeki tensor hızının ne kadarına ulaşıldığıdır: GeForce kartlarda ${p(CONSUMER_COMPUTE_EFFICIENCY)} (ölçüldü), diğerlerinin çoğunda ${p(COMPUTE_EFFICIENCY)} (tahmin).`,
  `<strong><code>c</code> katman maliyeti.</strong> Bir adımın, okumaların dışında katman başına harcadığı süredir: GeForce kartlarda ${dec(l, String(CONSUMER_LAYER_MS))} ms (vLLM 0.36.0 ile ölçüldü), diğerlerinin çoğunda ${dec(l, String(LAYER_MS))} ms; bu değer yayınlanmış veri merkezi rakamlarına daha iyi uyuyor.`,
])}

<h2>Bellek: tahmin ve vLLM</h2>
<p>Aralık 2026'da ${T4070} üzerinde vLLM 0.36.0'ı ${SUM.startups} kez açıp açılış loglarını okuduk. Ek yükte CUDA context'i iki tarafta da sayılmadı. Her hücrede önce tahmin, sonra vLLM'in değeri var; birim GiB.</p>
${table(["Model", "Ağırlıklar", "Ek yük", "Ek yük farkı", "Batch token / dizi"], startupRows(l, "görüntü profili kapalı"))}
<p class="note">Tahmin / vLLM. Batch token ve dizi sayısı: <code>max_num_batched_tokens</code> ve <code>max_num_seqs</code>.</p>
<p>Ağırlıklarda en büyük sapma Gemma 3 1B'de; vLLM bizim saydığımızdan fazlasını yükledi. Logunda kaç tam uzunlukta isteğin sığdığı yazan ${SUM.requestRuns} açılışta, vLLM'in ayırdığı cache alanını bizim KV boyutumuza bölünce aynı sayı çıktı; en büyük fark %${dec(l, (SUM.requests * 100).toFixed(1))}.</p>

<h2>Hız: tahmin ve vLLM</h2>
<p>Aynı kartta ${SUM.decodeModels} modelin hızını <code>vllm serve</code> ile ölçtük. Decode, iki token arasındaki milisaniyedir; istemler 128 token, üretim 129 token. Tabloda tek istek ve aynı anda çalıştırdığımız en çok istek var. Son iki sütun, ölçtüğümüz bütün yükler içindeki en büyük sapmadır. Artı işareti tahminin yavaş, eksi işareti hızlı kaldığını gösterir.</p>
${table(["Model", "1 istek, ms", "En çok istek, ms", "Decode sapması", "İlk token sapması"], decodeRows(l, RTX.decode, RTX.ttft))}
<p class="note">Tahmin / ölçüm. İlk token süreleri tek istek içindir; istemler 64 ile 4.096 token arasında.</p>
<p>Dense modellerde sapma decode'da en çok ${p(SUM.decodeDense)}, ilk token'da ${p(SUM.ttftDense)}. MoE modelleri daha zor: decode'da ${p(SUM.decodeMoe)}, ilk token'da ${p(SUM.ttftMoe)} oranına kadar çıkıyor. Aynı anda 4 ile 32 istekte decode tahmini yavaş, ilk token tahmini ise çoğunlukla iyimser kalıyor.</p>

<h3>Strix Halo</h3>
<p>Ryzen AI Max+ 395 üzerinde, vLLM'in ROCm sürümüyle iki modeli de ölçtük. Bu makinenin sabitleri kendine ait ve bu ölçümlerden geliyor. Tek istekte tahmin yakın; aynı anda daha çok istekte ya da kısa istemde gerçek hız tahminin yarısının altına inebiliyor. Bu makinenin rakamlarını üst sınır olarak okuyun.</p>
${table(["Model", "1 istek, ms", "En çok istek, ms", "Decode sapması", "İlk token sapması"], decodeRows(l, STRIX.decode, STRIX.ttft))}
<p class="note">Tahmin / ölçüm.</p>

<h2>Başkalarının yayınladığı rakamlar</h2>
<p>Elimizde olmayan donanım için üreticilerin ve llama.cpp projesinin tek istekte yayınladığı rakamlara bakıyoruz. “Ayar” yazan satırlar, modeli GPU'lara bölmenin maliyetini belirlemekte kullanıldı; tutmaları beklenir. “Kontrol” yazan satırların sabitlerde payı yok.</p>
${table(["Model", "GPU ve kaynak", "Token başına ms", "Fark", "Rolü"], publishedRows(l, "ayar", "kontrol"))}
<p class="note">Tahmin / yayınlanan. Daha fazla rakam, linkleri ve çekinceleriyle ${link(blob("docs/audit-2026-10-15/hiz-kaynaklari.md"), "kaynak listesinde")} (İngilizce).</p>
<p>İki satır açıklama istiyor. NVIDIA'nın H200 için verdiği BF16 rakamı, H200'ün bant genişliği daha yüksek olduğu halde kendi H100 rakamından yavaş; büyük olasılıkla kurulumlar farklı. Sekiz B200 üzerindeki gpt-oss-120b ise tahminimizden epey hızlı; bu tür kurulumlarda tahmini düşük kabul edin.</p>
<p>İlk token süresi, ${link(PUBLISHED_TTFT[0].url, "NVIDIA'nın NIM ölçümlerindeki")} Llama 3.1 8B için en çok ${p(SUM.promptsWorst)} sapıyor:</p>
${table(["GPU", "İstem, token", "İlk token, ms", "Fark", "Rolü"], promptRows(l, "ayar", "kontrol"))}

<h2>Bu neyi kanıtlıyor, neyi kanıtlamıyor</h2>
<p>Ek yük ve hız sabitleri, yukarıdaki ${T4070} ölçümlerinin kendisine göre ayarlandı. O tablolar formüllerin bu kartı iyi anlattığını gösterir, başka bir kart için bağımsız kanıt sayılmaz. Bağımsız dayanak, “kontrol” satırları ve otomatik testlerin de aradığı şu yayınlanmış sonuçlardır:</p>
${list([
  `${link("https://arxiv.org/abs/1910.02054", "ZeRO")}: Adam ile mixed-precision eğitimde parametre başına 16 bayt.`,
  `${link("https://arxiv.org/abs/2305.14314", "QLoRA")}: 48 GB'lık tek GPU'da fine-tune edilen 65B model.`,
  `${link("https://arxiv.org/abs/2405.04434", "DeepSeek-V2")}: MLA cache'inin boyutu.`,
  `${link("https://arxiv.org/abs/2508.10925", "gpt-oss")}: 80 GB'lık tek GPU'da çalışan 120B model.`,
])}

<h2>Bilinen sınırlar</h2>
${list([
  `<strong>Veri merkezi GPU'larını biz ölçmedik.</strong> Bunlardaki ${p(COMPUTE_EFFICIENCY)} tensor verimi bir tahmin; tek dayanağı yukarıdaki yayınlanmış ilk token rakamları.`,
  `<strong>Birden çok GPU'yu biz ölçmedik.</strong> İletişim tamponları için saydığımız ${dec(l, String(COMM_GIB))} GiB tahmindir. Çok sayıda GPU'ya bölünen büyük MoE modellerinde, yayınlanmış loglara göre vLLM saydığımızdan fazlasını kullanıyor; fazladan yer bırakın.`,
  `<strong>İlk token süresinde kuyruk yok.</strong> Süre, boş bir sunucudaki tek istek içindir.`,
  `<strong>Yalnız vLLM'in bellek kullanımı modelleniyor.</strong> llama.cpp, TGI, SGLang ve diğerleri belleği farklı ayırır.`,
  `<strong>Sürümler değişir.</strong> Cache düzeni ve bellek bütçesi vLLM 0.36.0'ın kaynak kodunu izler. Ek yük sabitleri ve GeForce hızları bu sürümle ölçüldü. 0.31.0'dan 0.36.0'a geçince kartımızda her adım yaklaşık 1 ms kısaldı, örnekleyicinin belleği arttı; başka bir sürüm de daha çok ya da daha az kullanabilir. İki ölçüm arasında ekran kartı sürücüsü de değişti.`,
])}
<p>Sonuçları donanım seçmek ve deneme planlamak için kullanın. Satın almadan ya da canlıya almadan önce kendi modelinizi gerçek makinede çalıştırın.</p>

<h2>Kendiniz kontrol edin</h2>
<p>Hesap motoru, açılış logları, süre ölçümleri ve testler herkese açık. Bu sayfadaki tablolar her derlemede onlardan yeniden hesaplanır.</p>
<ul class="links"><li>${link(`${REPO}/tree/main/${FIXTURES}`, "vLLM logları ve süreler")}</li><li>${link(blob("docs/olcum-vllm-0.36-2026-12-30.md"), "Nasıl ölçtük (İngilizce)")}</li><li>${link(`${REPO}/tree/main/src/lib`, "Motorun kaynak kodu")}</li><li>${link(`${REPO}/issues`, "Yanlış sayı bildir")}</li></ul>
<p class="note">vLLM açılış logunuz hesaplayıcıyla uyuşmuyorsa logla birlikte bir issue açın; yeni bir teste dönüşebilir.</p>

<h2>Kim yapıyor</h2>
<p>LLMScale'i Tahir Ali Cengiz geliştiriyor ve sürdürüyor (${link("https://github.com/tahircengiz", "GitHub")}, ${link("https://tr.linkedin.com/in/tahircengiz", "LinkedIn")}). Kod AGPL-3.0 ile açık kaynak. Veriler, hesaplamalar ve çeviriler yapay zekâ yardımıyla hazırlandı ve hata içerebilir; ölçümler ve testler bu yüzden sonuçların yanında yayınlanıyor.</p>
<ul class="links"><li><a class="primary" href="${href(l)}">Hesaplayıcıyı aç</a></li></ul>`,
    };
  },
};

for (const lang of FEED_LANGS) {
  const t = TEXT[lang]();
  const html = page({
    lang,
    langs: FEED_LANGS,
    file: METHODOLOGY_FILE,
    label: t.crumb,
    title: t.title,
    description: t.description,
    h1: t.h1,
    crumbs: [{ name: "LLMScale", file: "" }, { name: t.crumb }],
    body: t.body,
    css: ".guide h3{font-size:1rem;margin:1.5rem 0 .5rem}\n.guide .answer ul.plain{margin:.5rem 0 0;color:var(--muted);font-size:.9375rem}\n.guide .answer ul.plain strong{color:var(--fg)}\n.guide td>code{display:block;min-width:17rem;white-space:normal;background:none;padding:0;line-height:1.6}\n.guide th small{display:block;color:var(--faint);font-size:.75rem;font-weight:400}\n.guide tbody th{white-space:normal;overflow-wrap:anywhere;min-width:8.5rem}\n.guide .note{margin-top:.6rem}\n.guide .scroll+ul.plain{margin-top:1rem}",
    ld: {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: t.h1,
      description: t.description,
      inLanguage: LANG_META[lang].hreflang,
      url: url(lang, METHODOLOGY_FILE),
      mainEntityOfPage: url(lang, METHODOLOGY_FILE),
      image: defaultImage(url(DEFAULT_LANG)),
      isPartOf: webSite(url(DEFAULT_LANG)),
      publisher: publisher(url(DEFAULT_LANG)),
      author: AUTHOR,
    },
  });
  const rel = `${LANG_META[lang].prefix}${METHODOLOGY_FILE}`;
  const path = join(outDir, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html);
  console.log(`ok    ${rel}  ${words(html.slice(html.indexOf("<main")))} words`);
}
