import { DTYPE_BYTES, type Dtype, type ModelArch, type SharedCompressed } from "./calc.ts";
import { VLLM_UTIL } from "./overhead.ts";

// Shareable state encoded in the URL query string so a configured calculation
// can be linked directly (great for the "share this estimate" use case).

export interface AppState {
  hfId: string;
  arch: ModelArch | null;
  weightDtype: Dtype;
  kvDtype: Dtype;
  contextLength: number;
  concurrency: number;
  /** Share of each card the engine may fill: vLLM's --gpu-memory-utilization. */
  gpuUtil: number;
  /** A typical request, for concurrency as it runs (calc.ts, typicalConcurrency):
   *  average prompt and output tokens, and the prefix every prompt shares. A
   *  prompt of 0 means not set. */
  loadPrompt: number;
  loadOutput: number;
  loadPrefix: number;
  gpuId: string;
  migId: string;
  /** How many of the chosen card there are: 1 sizes one card and says how many it
   *  takes; more sizes the deployment on exactly that many (calc.ts, layoutsOn). */
  gpuCount: number;
}

/** True when the app opened on nothing of its own — no model, no architecture,
 *  no device. Every model and device in the analytics data is then a value a
 *  person picked, so the report no longer has to guess which of them were ours.
 *
 *  `arch` counts: the Custom tab produces a shareable link carrying `p`/`L`/…
 *  and no model id, and its recipient lands on a populated page. The traffic
 *  report reads the same three things (`scripts/traffic.ts`, `hasArch`), so the
 *  `landed` event and the report agree on what a blank arrival is — a
 *  cross-check that classified the same visit two ways would be worse than
 *  none. Keep the two definitions in step. */
export function isBlankStart(s: AppState): boolean {
  return !s.hfId && !s.arch && !s.gpuId;
}

export const DEFAULT_STATE: AppState = {
  hfId: "",
  arch: null,
  weightDtype: "bf16",
  kvDtype: "fp16",
  contextLength: 8192,
  concurrency: 1,
  gpuUtil: VLLM_UTIL,
  loadPrompt: 0,
  loadOutput: 0,
  loadPrefix: 0,
  // Deliberately empty: the app opens on no model and no device. A default we
  // put in front of people is indistinguishable from a choice they made, and a
  // crawler that renders the page used to emit our default as if it were one.
  // Both problems disappear when there is nothing to emit. See docs/traffic-report.md.
  gpuId: "",
  migId: "",
  gpuCount: 1,
};

export function encodeState(s: AppState): string {
  const p = new URLSearchParams();
  if (s.hfId) p.set("m", s.hfId);
  if (s.arch) {
    p.set("p", String(s.arch.numParams));
    p.set("L", String(s.arch.numLayers));
    p.set("h", String(s.arch.hiddenSize));
    p.set("a", String(s.arch.numAttentionHeads));
    p.set("k", String(s.arch.numKeyValueHeads));
    if (s.arch.headDim) p.set("d", String(s.arch.headDim));
    // The model's own limit: without it a reload sized "max context" past what the
    // model reads (Qwen3-30B-A3B showed 81,104 tokens against its 40,960).
    if (s.arch.maxContext) p.set("mc", String(s.arch.maxContext));
    // Without these two an MLA model decodes back as ordinary GQA and its KV
    // cache comes out ~25x too large. The app writes this URL itself, so leaving
    // them out broke every reload and every shared estimate, not just links
    // people typed by hand.
    if (s.arch.kvLoraRank) p.set("kl", String(s.arch.kvLoraRank));
    // GLM-5.3-Flash's positional part is 0, which is still MLA (calc.ts usesMla).
    // DeepSeek V4's compressed entry holds it too (calc.ts v4Bytes): left out, a
    // reload took 64, right for V4-Flash and V4-Pro only.
    if ((s.arch.kvLoraRank || s.arch.compressedAttn) && typeof s.arch.qkRopeHeadDim === "number") p.set("qr", String(s.arch.qkRopeHeadDim));
    // Without it a MoE model decodes back as dense on every reload and shared link,
    // and its decode estimate reads every expert instead of the routed few.
    if (s.arch.activeParams) p.set("ap", String(Math.round(s.arch.activeParams)));
    // Without these the weights count the speculative-decoding layers again, and
    // decode reads lookup tables in full.
    if (s.arch.specParams) p.set("xp", String(Math.round(s.arch.specParams)));
    if (s.arch.lookupParams) p.set("lk", String(Math.round(s.arch.lookupParams)));
    // …and without this one those tables move from the server's memory onto the GPUs.
    if (s.arch.lookupOnHost) p.set("lh", "1");
    // The same for everything else the sizing reads (calc.ts, perf.ts): without
    // them a reload or a shared link counts every layer at full context again,
    // sizes a quantized checkpoint per parameter, and reads every MoE expert as
    // if the batch were one sequence.
    const a = s.arch;
    if (a.vocabSize) p.set("v", String(a.vocabSize));
    // The overhead's activation peak reads the feed-forward widths (overhead.ts).
    if (a.intermediateSize) p.set("i", String(a.intermediateSize));
    if (a.moeIntermediateSize) p.set("mi", String(a.moeIntermediateSize));
    if (a.tieEmbeddings) p.set("te", "1");
    if (a.attnLayers !== undefined) p.set("al", String(a.attnLayers));
    if (a.slidingLayers && a.slidingWindow) {
      p.set("sl", String(a.slidingLayers));
      p.set("sw", String(a.slidingWindow));
    }
    // Gemma 4's global layers: without them every layer takes the sliding shape.
    if (a.globalAttn) p.set("ga", `${a.globalAttn.kvHeads}.${a.globalAttn.headDim}`);
    if (a.vHeadDim) p.set("vd", String(a.vHeadDim));
    if (a.crossAttn) p.set("ca", `${a.crossAttn.layers}.${a.crossAttn.tokens}`);
    // DeepSeek V4's compressed layers: without them it decodes as one entry per token.
    if (a.compressedAttn) {
      const c = a.compressedAttn;
      p.set("cx", [c.csa, c.hca, c.window, c.indexDim, ...(c.topk ? [c.topk] : [])].join("."));
      // V4.1's shared caches: without them it decodes with no compressed layers at all.
      if (c.shared?.length) p.set("cs", c.shared.map((g) => [g.ratio, g.sources, g.keys, g.readers, g.indexers].join(".")).join("_"));
      // …and where a pipeline stage may start: without them it runs on one stage only.
      if (c.cuts?.length) p.set("cp", c.cuts.join("."));
    }
    // DeepSeek Sparse Attention: without it the indexer keys drop out of the cache.
    if (a.sparseAttn) {
      const d = a.sparseAttn;
      p.set("dx", [d.topk, d.indexDim, d.indexLayers, ...(d.kpool ? [d.kpool] : [])].join("."));
    }
    if (a.unmodelled?.length) p.set("um", a.unmodelled.join(","));
    // A placeholder stays one through a reload: its figures are not the model's.
    if (a.placeholder) p.set("ph", "1");
    if (a.notInVllm) p.set("nv", `${a.notInVllm.arch}${a.notInVllm.until ? `@${a.notInVllm.until}` : ""}${a.notInVllm.linear ? "!" : ""}`);
    if (a.ownRuntime) p.set("or", a.ownRuntime);
    // Without it a reload gives an encoder a cache vLLM never allocates.
    if (a.encoderOnly) p.set("eo", "1");
    if (a.transformersBackend) p.set("tb", "1");
    if (a.stateBytesPerSeq) p.set("st", String(a.stateBytesPerSeq));
    if (a.stateLayers) p.set("sn", String(a.stateLayers));
    if (a.numExperts && a.expertsPerToken) {
      p.set("ne", String(a.numExperts));
      p.set("ek", String(a.expertsPerToken));
    }
    if (a.shipped) {
      p.set("sd", a.shipped.dtype);
      p.set("sb", String(a.shipped.bytes));
      if (a.shipped.spec) p.set("sx", String(a.shipped.spec));
    }
    // MXFP4 experts: the rest of the model stays 16-bit, and vLLM pads them per card.
    if (a.mxfp4) p.set("mx", "1");
    // The vision encoder's profiling peak is part of a multimodal model's overhead.
    if (a.vision) p.set("vi", `${a.vision.patches}.${a.vision.tokens}.${a.vision.hidden}`);
  }
  p.set("wd", s.weightDtype);
  p.set("kd", s.kvDtype);
  p.set("ctx", String(s.contextLength));
  p.set("n", String(s.concurrency));
  // Left out at vLLM's default, so a link only carries a share someone chose.
  if (s.gpuUtil !== VLLM_UTIL) p.set("gu", String(s.gpuUtil));
  if (s.loadPrompt > 0) {
    p.set("lp", String(s.loadPrompt));
    p.set("lo", String(s.loadOutput));
    if (s.loadPrefix > 0) p.set("lx", String(s.loadPrefix));
  }
  // Absent, not empty, while no device is chosen — an empty `g=` would still
  // read as a value and would land in the analytics data as one.
  if (s.gpuId) p.set("g", s.gpuId);
  if (s.migId) p.set("mig", s.migId);
  if (s.gpuCount > 1) p.set("gn", String(s.gpuCount));
  return p.toString();
}

/** "csa.hca.window.indexDim[.topk]", and V4.1's "ratio.sources.keys.readers.indexers_…"
 *  and "0.cut.cut…", as encodeState writes them. */
function compressedOf(v: string | null, groups: string | null, cuts: string | null): ModelArch["compressedAttn"] {
  const n = (v ?? "").split(".").map(Number);
  const shared = sharedOf(groups);
  if ((n.length !== 4 && n.length !== 5) || !n.every((x) => Number.isInteger(x) && x >= 0) || n[0] + n[1] + (shared?.length ?? 0) === 0 || !n[2]) return undefined;
  const out: ModelArch["compressedAttn"] = { csa: n[0], hca: n[1], window: n[2], indexDim: n[3] };
  if (n[4]) out.topk = n[4];
  if (shared) out.shared = shared;
  const at = (cuts ?? "").split(".").map(Number);
  if (shared && cuts && at[0] === 0 && at.every((x, i) => Number.isInteger(x) && x >= 0 && (i === 0 || x > at[i - 1]))) out.cuts = at;
  return out;
}

function sharedOf(v: string | null): SharedCompressed[] | undefined {
  if (!v) return undefined;
  const out: SharedCompressed[] = [];
  for (const part of v.split("_")) {
    const n = part.split(".").map(Number);
    if (n.length !== 5 || !n.every((x) => Number.isInteger(x) && x >= 0) || !n[0] || !n[1] || n[2] > n[1]) return undefined;
    out.push({ ratio: n[0], sources: n[1], keys: n[2], readers: n[3], indexers: n[4] });
  }
  return out;
}

/** "layers.tokens", as encodeState writes it. */
function crossOf(v: string | null): ModelArch["crossAttn"] {
  const n = (v ?? "").split(".").map(Number);
  if (n.length !== 2 || !n.every((x) => Number.isInteger(x) && x > 0)) return undefined;
  return { layers: n[0], tokens: n[1] };
}

/** "patches.tokens.hidden", as encodeState writes it. */
function visionOf(v: string | null): ModelArch["vision"] {
  const n = (v ?? "").split(".").map(Number);
  if (n.length !== 3 || !n.every((x) => Number.isInteger(x) && x > 0)) return undefined;
  return { patches: n[0], tokens: n[1], hidden: n[2] };
}

/** "kvHeads.headDim", as encodeState writes it. */
function globalOf(v: string | null): ModelArch["globalAttn"] {
  const n = (v ?? "").split(".").map(Number);
  if (n.length !== 2 || !n.every((x) => Number.isInteger(x) && x > 0)) return undefined;
  return { kvHeads: n[0], headDim: n[1] };
}

/** "topk.indexDim.indexLayers[.kpool]", as encodeState writes it. */
function sparseOf(v: string | null): ModelArch["sparseAttn"] {
  const n = (v ?? "").split(".").map(Number);
  if ((n.length !== 3 && n.length !== 4) || !n.every((x) => Number.isInteger(x) && x > 0)) return undefined;
  const out: ModelArch["sparseAttn"] = { topk: n[0], indexDim: n[1], indexLayers: n[2] };
  if (n[3] > 1) out.kpool = n[3];
  return out;
}

/** "Class@version" or "Class!", as encodeState writes it. */
function notInVllmOf(v: string | null): ModelArch["notInVllm"] {
  const m = /^([A-Za-z0-9_]{1,64})(?:@([0-9.]{1,12}))?(!)?$/.exec(v ?? "");
  if (!m || (!m[2] && !m[3])) return undefined;
  const out: NonNullable<ModelArch["notInVllm"]> = { arch: m[1] };
  if (m[2]) out.until = m[2];
  if (m[3]) out.linear = true;
  return out;
}

/** A class name as an auto_map writes it ("modeling_d3.D3Model"); anything else is dropped. */
function ownRuntimeOf(v: string | null): string | undefined {
  return v && /^[\w./-]{1,128}$/.test(v) ? v : undefined;
}

/** Config key names, as encodeState writes them; anything else is dropped. */
function unmodelledOf(v: string | null): string[] | undefined {
  const keys = (v ?? "").split(",").map((k) => k.trim()).filter((k) => /^[a-z0-9_ ().:]{1,48}$/i.test(k)).slice(0, 12);
  return keys.length ? keys : undefined;
}

function num(v: string | null): number | undefined {
  if (v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** A size or a count: positive and finite, or nothing. A hand-edited `ctx=-8192`
 *  or `p=-8e9` used to come out as negative GiB. */
export function pos(v: string | null): number | undefined {
  const n = num(v);
  return n !== undefined && n > 0 ? n : undefined;
}

/** A count of whole things (layers, heads, widths): anything else is dropped, as the
 *  dotted fields above drop it. Not for the attention and sliding layer counts, which
 *  hold an average (layers.ts): 46.375 for Nemotron-51B, 43.5 for MiMo-V2-Flash. */
function int(v: string | null): number | undefined {
  const n = pos(v);
  return Number.isInteger(n) ? n : undefined;
}

/** A count that may be zero (layers with no cache, a rope part of 0), never negative. */
export function nonneg(v: string | null): number | undefined {
  const n = num(v);
  return n !== undefined && n >= 0 ? n : undefined;
}

/** A whole number a link carries, held to the limits its field has on the page;
 *  `d` when the link has none or it is not a size (`b=-8`, `b=Infinity`). */
export function whole(v: string | null, d: number, min: number, max = Infinity): number {
  return Math.max(min, Math.min(max, Math.round(pos(v) ?? d)));
}

/** A precision the engine sizes; anything else (`wd=fp4`) gave "NaN GiB". */
export function dtype(v: string | null): Dtype | undefined {
  return v !== null && Object.prototype.hasOwnProperty.call(DTYPE_BYTES, v) ? (v as Dtype) : undefined;
}

export function decodeState(search: string): Partial<AppState> {
  const p = new URLSearchParams(search);
  const out: Partial<AppState> = {};
  if (p.get("m")) out.hfId = p.get("m")!;

  const numParams = pos(p.get("p"));
  const numLayers = int(p.get("L"));
  const hiddenSize = int(p.get("h"));
  const numAttentionHeads = int(p.get("a"));
  const numKeyValueHeads = int(p.get("k"));
  if (numParams && numLayers && hiddenSize && numAttentionHeads && numKeyValueHeads) {
    out.arch = {
      numParams,
      numLayers,
      hiddenSize,
      numAttentionHeads,
      numKeyValueHeads,
      headDim: int(p.get("d")),
      maxContext: int(p.get("mc")),
      kvLoraRank: int(p.get("kl")),
      qkRopeHeadDim: nonneg(p.get("qr")),
      activeParams: pos(p.get("ap")),
      specParams: pos(p.get("xp")),
      lookupParams: pos(p.get("lk")),
      lookupOnHost: p.get("lh") === "1" ? true : undefined,
      vocabSize: int(p.get("v")),
      intermediateSize: int(p.get("i")),
      moeIntermediateSize: int(p.get("mi")),
      tieEmbeddings: p.get("te") === "1" ? true : undefined,
      attnLayers: nonneg(p.get("al")),
      slidingLayers: pos(p.get("sl")),
      slidingWindow: int(p.get("sw")),
      globalAttn: globalOf(p.get("ga")),
      vHeadDim: int(p.get("vd")),
      crossAttn: crossOf(p.get("ca")),
      compressedAttn: compressedOf(p.get("cx"), p.get("cs"), p.get("cp")),
      sparseAttn: sparseOf(p.get("dx")),
      unmodelled: unmodelledOf(p.get("um")),
      notInVllm: notInVllmOf(p.get("nv")),
      ownRuntime: ownRuntimeOf(p.get("or")),
      encoderOnly: p.get("eo") === "1" ? true : undefined,
      transformersBackend: p.get("tb") === "1" ? true : undefined,
      placeholder: p.get("ph") === "1" ? true : undefined,
      stateBytesPerSeq: pos(p.get("st")),
      stateLayers: int(p.get("sn")),
      numExperts: int(p.get("ne")),
      expertsPerToken: int(p.get("ek")),
      mxfp4: p.get("mx") === "1" ? true : undefined,
      vision: visionOf(p.get("vi")),
    } as ModelArch;
    const sd = dtype(p.get("sd"));
    const sb = pos(p.get("sb"));
    const sx = pos(p.get("sx"));
    if (sd && sb) out.arch.shipped = { dtype: sd, bytes: sb, ...(sx && sx < sb ? { spec: sx } : {}) };
    // Drop what the URL did not carry, so a decoded arch has no undefined keys.
    for (const k of Object.keys(out.arch) as (keyof ModelArch)[]) if (out.arch[k] === undefined) delete out.arch[k];
  }

  const wd = dtype(p.get("wd"));
  if (wd) out.weightDtype = wd;
  const kd = dtype(p.get("kd"));
  if (kd) out.kvDtype = kd;
  const ctx = pos(p.get("ctx"));
  if (ctx) out.contextLength = Math.max(1, Math.round(ctx));
  const n = pos(p.get("n"));
  if (n) out.concurrency = Math.max(1, Math.round(n));
  // Links made before 2026-10-13 carry `ov`, a share of the weights and cache added
  // as overhead; the overhead is now sized per GPU, so it is not read.
  const gu = num(p.get("gu"));
  if (gu !== undefined && gu > 0 && gu <= 1) out.gpuUtil = gu;
  const lp = num(p.get("lp"));
  if (lp && lp > 0) {
    out.loadPrompt = Math.max(1, Math.round(lp));
    out.loadOutput = Math.max(0, Math.round(num(p.get("lo")) ?? 0));
    out.loadPrefix = Math.max(0, Math.round(num(p.get("lx")) ?? 0));
  }
  if (p.get("g")) out.gpuId = p.get("g")!;
  if (p.get("mig")) out.migId = p.get("mig")!;
  const gn = num(p.get("gn"));
  if (gn && Number.isInteger(gn) && gn > 1 && gn <= 1024) out.gpuCount = gn;
  return out;
}
