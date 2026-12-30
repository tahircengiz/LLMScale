import { useId, useMemo, useState } from "react";
import { track } from "../lib/analytics";
import { useLang } from "../lib/i18n";
import { langHome } from "../lib/langPath";
import { formatBytes, formatGiB, formatInt, formatParams } from "../lib/format";
import {
  AMBER,
  AMBER_TEXT,
  COBALT,
  COBALT_TEXT,
  GREEN,
  GREEN_TEXT,
  GREY,
  PURPLE,
  RED,
  RED_TEXT,
  tint,
} from "../lib/palette";
import {
  BIT_FORMATS,
  LAB_GPUS,
  LAB_GPU_COUNTS,
  LAB_MODELS,
  LAB_PRECISIONS,
  SAMPLE_LOGITS,
  attentionKindOf,
  causalPairs,
  compareAttentionVariants,
  drawFromDistribution,
  embeddingFootprint,
  evaluateSampling,
  fitBudgetReport,
  labGpu,
  labModel,
  parallelismReport,
  previewChunks,
  rooflineReport,
  stackBreakdown,
  type LabGpuCount,
  type LabGpuId,
  type LabModelId,
  type LabPrecision,
} from "../lib/learnLab";
import { resolveHeadDim, usesMla } from "../lib/calc";
import { Badge, Card, SectionTitle, Segmented, Stat } from "../components/ui";
import { Donut, GqaDiagram, HBars, LineChart } from "../components/charts";

type StepId = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const STEPS: readonly StepId[] = [1, 2, 3, 4, 5, 6, 7];

const PROMPT_PRESETS = [
  {
    id: "prose",
    labelKey: "learn.m1.preset.en",
    text: "Transformers cache past keys and values so autoregressive decoding avoids recomputing the prefix.",
  },
  {
    id: "agglutinative",
    labelKey: "learn.m1.preset.tr",
    text: "Dönüştürücüler önceki anahtar ve değer vektörlerini önbellekte tutarak gereksiz hesaplamayı önler.",
  },
  {
    id: "json",
    labelKey: "learn.m1.preset.code",
    text: '{"model":"Qwen3-30B-A3B","max_model_len":32768,"kv_cache_dtype":"fp8"}',
  },
] as const;

const MASK_TOKENS = ["The", "GPU", "streams", "weights", "every", "token"] as const;

function archBadgeKey(m: ReturnType<typeof labModel>): string {
  if (usesMla(m)) return "learn.bench.arch.moeMla";
  if (m.isMoE) return "learn.bench.arch.moeGqa";
  return "learn.bench.arch.dense";
}

function ControlGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="min-w-0">
      <div id={id} className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </div>
      {children}
    </div>
  );
}

export function LearnPage() {
  const { t, lang } = useLang();
  const base = import.meta.env.BASE_URL;
  const home = langHome(base, lang);

  // Persistent specimen bench shared across all 6 labs
  const [step, setStep] = useState<StepId>(1);
  const [modelId, setModelId] = useState<LabModelId>("llama-3.1-8b");
  const [gpuId, setGpuId] = useState<LabGpuId>("h100-80");
  const [precision, setPrecision] = useState<LabPrecision>("bf16");

  // Module-local interactive state
  const [sampleText, setSampleText] = useState<string>(PROMPT_PRESETS[0].text);
  const [m1SeqLen, setM1SeqLen] = useState<number>(2048);

  const [maskRow, setMaskRow] = useState<number>(4);
  const [m2Ctx, setM2Ctx] = useState<number>(32768);
  const [m2Users, setM2Users] = useState<number>(8);
  const [m2KvDtype, setM2KvDtype] = useState<"fp16" | "fp8">("fp16");

  const [m3Batch, setM3Batch] = useState<number>(1);

  const [m4Prompt, setM4Prompt] = useState<number>(2048);
  const [m4Batch, setM4Batch] = useState<number>(1);
  const [m4GenTokens, setM4GenTokens] = useState<number>(0);

  const [temp, setTemp] = useState<number>(0.8);
  const [topK, setTopK] = useState<number>(5);
  const [topP, setTopP] = useState<number>(0.9);
  const [draws, setDraws] = useState<string[]>([]);

  const [m6Ctx, setM6Ctx] = useState<number>(32768);
  const [m6Users, setM6Users] = useState<number>(4);
  const [m6KvDtype, setM6KvDtype] = useState<"fp16" | "fp8">("fp16");

  const [m7Gpus, setM7Gpus] = useState<LabGpuCount>(4);
  const [m7Ctx, setM7Ctx] = useState<number>(8192);
  const [m7Users, setM7Users] = useState<number>(8);

  const model = useMemo(() => labModel(modelId), [modelId]);
  const gpu = useMemo(() => labGpu(gpuId), [gpuId]);

  const maxCtxForModel = Math.min(model.maxContext ?? 131072, 131072);
  const effectiveM2Ctx = Math.min(m2Ctx, maxCtxForModel);
  const effectiveM6Ctx = Math.min(m6Ctx, maxCtxForModel);
  const effectiveM7Ctx = Math.min(m7Ctx, maxCtxForModel);

  // Module 1 computations
  const chunkView = useMemo(() => previewChunks(sampleText), [sampleText]);
  const emb = useMemo(() => embeddingFootprint(model, m1SeqLen), [model, m1SeqLen]);

  // Module 2 computations
  const attnRows = useMemo(
    () => compareAttentionVariants(model, m2KvDtype, effectiveM2Ctx, m2Users),
    [model, m2KvDtype, effectiveM2Ctx, m2Users],
  );
  const headDim = resolveHeadDim(model);
  const attnKind = attentionKindOf(model);

  // Module 3 computations
  const stack = useMemo(() => stackBreakdown(model, precision, m3Batch), [model, precision, m3Batch]);

  // Module 4 computations
  const effectiveM4Seq = m4Prompt + m4GenTokens;
  const roof = useMemo(
    () => rooflineReport(model, gpu, precision, "fp16", effectiveM4Seq, m4Batch),
    [model, gpu, precision, effectiveM4Seq, m4Batch],
  );

  // Module 5 computations
  const sampling = useMemo(() => evaluateSampling(SAMPLE_LOGITS, temp, topK, topP), [temp, topK, topP]);

  // Module 6 computations
  const budget = useMemo(
    () => fitBudgetReport(model, gpu, precision, m6KvDtype, effectiveM6Ctx, m6Users),
    [model, gpu, precision, m6KvDtype, effectiveM6Ctx, m6Users],
  );

  // Module 7 computations
  const parallel = useMemo(
    () => parallelismReport(model, gpu, precision, "fp16", effectiveM7Ctx, m7Users, m7Gpus),
    [model, gpu, precision, effectiveM7Ctx, m7Users, m7Gpus],
  );

  const calcUrl = `${home}?m=${encodeURIComponent(model.hfId)}&wd=${precision}&kd=${m6KvDtype}&ctx=${effectiveM6Ctx}&u=${m6Users}&g=${gpu.id}`;
  const anatomyUrl = `${home}anatomy.html?m=${encodeURIComponent(model.hfId)}`;
  const vllmUrl = `${home}vllm.html?m=${encodeURIComponent(model.hfId)}&gpu=${gpu.id}`;
  const vllmMultiUrl = `${home}vllm.html?m=${encodeURIComponent(model.hfId)}&gpu=${gpu.id}&n=${m7Gpus}`;
  const planUrl = `${home}plan.html?m=${encodeURIComponent(model.hfId)}&gpu=${gpu.id}&wd=${precision}`;

  return (
    <div className="space-y-4">
      {/* Persistent Specimen Lab Bench */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">{t("learn.bench.title")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">{t("learn.bench.sub")}</p>
            {/* On every step: the handoff links to the calculator only appear on step 6 */}
            <a
              href={home}
              onClick={() => track("learn_cta", { place: "bench", step })}
              className="mt-3 inline-flex items-center rounded-xl bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/10"
            >
              {t("learn.bench.calcOwn")} →
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{t(archBadgeKey(model))}</Badge>
            <Badge tone="neutral">{formatParams(model.numParams)}</Badge>
            <Badge tone="neutral">{gpu.bandwidthGBs ? `${formatInt(gpu.bandwidthGBs)} GB/s` : gpu.name}</Badge>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ControlGroup label={t("learn.bench.model")}>
              <Segmented<LabModelId>
                size="sm"
                value={modelId}
                onChange={(v) => {
                  setModelId(v);
                  setM4GenTokens(0);
                }}
                options={LAB_MODELS.map((m) => ({
                  value: m.id as LabModelId,
                  label: m.displayName.replace(" Instruct", ""),
                }))}
              />
            </ControlGroup>
          </div>
          <div className="lg:col-span-5">
            <ControlGroup label={t("learn.bench.gpu")}>
              <Segmented<LabGpuId>
                size="sm"
                value={gpuId}
                onChange={setGpuId}
                options={LAB_GPUS.map((g) => ({
                  value: g.id as LabGpuId,
                  label: g.name.replace(" (GB10)", "").replace(" SXM", ""),
                }))}
              />
            </ControlGroup>
          </div>
          <div className="lg:col-span-2">
            <ControlGroup label={t("learn.bench.precision")}>
              <Segmented<LabPrecision>
                size="sm"
                value={precision}
                onChange={setPrecision}
                options={LAB_PRECISIONS.map((p) => ({ value: p, label: p.toUpperCase() }))}
              />
            </ControlGroup>
          </div>
        </div>

        {/* 7-Step Interactive Lab Strip */}
        <nav aria-label={t("learn.bench.title")} className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
          {STEPS.map((s) => {
            const active = step === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                onClick={() => setStep(s)}
                className={
                  "flex items-center gap-2 rounded-xl px-2 py-2 text-left text-xs font-medium leading-tight ring-1 transition " +
                  (active
                    ? "bg-brand-600 text-onbrand ring-brand-500 shadow"
                    : "bg-ink-850/70 text-slate-300 ring-white/10 hover:bg-white/5 hover:text-white")
                }
              >
                <span
                  className={
                    "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold " +
                    (active ? "bg-white/20 text-onbrand" : "bg-brand-600/20 text-brand-400")
                  }
                >
                  {s}
                </span>
                <span>{t(`learn.step.${s}`)}</span>
              </button>
            );
          })}
        </nav>
      </Card>

      {/* Active Interactive Lab Module */}
      {step === 1 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="1" title={t("learn.m1.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m1.lead")}</p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Left: interactive chunk preview */}
            <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="learn-sample-text" className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m1.inputLabel")}
                </label>
                <div className="flex flex-wrap gap-1">
                  {PROMPT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSampleText(p.text)}
                      className="rounded-lg bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
                    >
                      {t(p.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                id="learn-sample-text"
                rows={3}
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                className="w-full resize-none rounded-xl bg-ink-900/70 p-2.5 font-mono text-xs text-white ring-1 ring-control outline-none focus:ring-brand-500/70"
              />
              <div className="flex flex-wrap gap-1.5">
                {chunkView.subwordPieces.map((piece, idx) => (
                  <span
                    key={idx}
                    className="rounded-md px-2 py-0.5 font-mono text-xs ring-1"
                    style={{
                      backgroundColor: tint(idx % 2 === 0 ? COBALT : GREEN, 12),
                      borderColor: tint(idx % 2 === 0 ? COBALT : GREEN, 35),
                      color: idx % 2 === 0 ? COBALT_TEXT : GREEN_TEXT,
                    }}
                  >
                    {piece}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <Stat label={t("learn.m1.bytes")} value={formatInt(chunkView.utf8Bytes)} />
                <Stat label={t("learn.m1.chunks")} value={formatInt(chunkView.chunks.length)} />
                <Stat label={t("learn.m1.pieces")} value={formatInt(chunkView.subwordPieces.length)} />
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">{t("learn.m1.disclaimer")}</p>
            </div>

            {/* Right: exact embedding matrix math from model config */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <Stat label={t("learn.m1.vocab")} value={formatInt(emb.vocabSize)} sub={model.displayName} />
                <Stat label={t("learn.m1.hidden")} value={formatInt(emb.hiddenSize)} sub="hidden_size" />
                <Stat
                  label={t("learn.m1.table")}
                  value={formatGiB(emb.tablesGiB)}
                  sub={`${formatParams(emb.totalTableParams)} · ${t(emb.tied ? "learn.m1.tied" : "learn.m1.untied")}`}
                />
                <Stat
                  label={t("learn.m1.vecBytes")}
                  value={formatBytes(emb.tokenVectorBytes)}
                  sub={`${formatInt(emb.hiddenSize)} × 2 B`}
                />
              </div>

              <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="learn-m1-seq" className="font-medium uppercase tracking-wide text-slate-400">
                    {t("learn.m1.seqSlider")}
                  </label>
                  <span className="font-mono font-semibold text-white">{formatInt(m1SeqLen)}</span>
                </div>
                <input
                  id="learn-m1-seq"
                  type="range"
                  min={128}
                  max={32768}
                  step={128}
                  value={m1SeqLen}
                  onChange={(e) => setM1SeqLen(Number(e.target.value))}
                  className="mt-2 w-full accent-brand-500"
                />
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-xs text-slate-400">
                    {t("learn.m1.seqMatrix", { n: formatInt(m1SeqLen), d: formatInt(emb.hiddenSize) })}
                  </span>
                  <span className="text-xl font-bold tabular-nums text-white">
                    {emb.sequenceMatrixMiB >= 1024
                      ? `${(emb.sequenceMatrixMiB / 1024).toFixed(2)} GiB`
                      : `${emb.sequenceMatrixMiB.toFixed(1)} MiB`}
                  </span>
                </div>
                <div className="mt-3 rounded-lg bg-ink-900/70 px-3 py-2 font-mono text-[11px] text-slate-300 ring-1 ring-white/5">
                  <span className="text-slate-400">{t("learn.formula")}: </span>
                  tables = vocab ({formatInt(emb.vocabSize)}) × d ({formatInt(emb.hiddenSize)}) × {emb.tied ? "1" : "2"} × 2 B ={" "}
                  {formatGiB(emb.tablesGiB)}
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="2" title={t("learn.m2.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m2.lead")}</p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: interactive causal mask */}
            <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-5">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("learn.m2.maskTitle")}</div>
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-center font-mono text-[11px]">
                  <thead>
                    <tr>
                      <th className="p-1 text-left text-slate-500">Q \ K</th>
                      {MASK_TOKENS.map((tok, j) => (
                        <th key={j} className="p-1 font-normal text-slate-400">
                          {tok}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MASK_TOKENS.map((tok, i) => {
                      const activeRow = i === maskRow;
                      return (
                        <tr key={i}>
                          <th className="p-0.5 text-left">
                            <button
                              type="button"
                              aria-pressed={activeRow}
                              onClick={() => setMaskRow(i)}
                              className={
                                "w-full rounded-md px-1.5 py-1 text-left font-mono text-[11px] transition " +
                                (activeRow ? "bg-brand-600 text-onbrand" : "text-slate-300 hover:bg-white/5")
                              }
                            >
                              {tok}
                            </button>
                          </th>
                          {MASK_TOKENS.map((_, j) => {
                            const visible = j <= i;
                            return (
                              <td
                                key={j}
                                onClick={() => setMaskRow(i)}
                                className="cursor-pointer rounded-md py-1.5 transition"
                                style={{
                                  backgroundColor: visible
                                    ? tint(activeRow ? COBALT : GREEN, activeRow ? 34 : 14)
                                    : "rgba(255,255,255,0.02)",
                                  color: visible ? (activeRow ? COBALT_TEXT : GREEN_TEXT) : "#6d7483",
                                  border: `1px solid ${visible ? tint(activeRow ? COBALT : GREEN, activeRow ? 55 : 22) : "rgba(255,255,255,0.06)"}`,
                                }}
                              >
                                {visible ? "1" : "−∞"}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {t("learn.m2.maskInfo", {
                  i: MASK_TOKENS[maskRow],
                  visible: maskRow + 1,
                  masked: MASK_TOKENS.length - (maskRow + 1),
                  n: MASK_TOKENS.length,
                  pairs: causalPairs(MASK_TOKENS.length),
                })}
              </p>

              <div className="pt-1">
                <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m2.gqaTitle", { model: model.displayName })}
                </div>
                {usesMla(model) ? (
                  <p className="rounded-lg bg-ink-900/70 p-3 text-xs leading-relaxed text-slate-300 ring-1 ring-white/10">
                    {t("learn.m2.mlaNote", {
                      q: model.numAttentionHeads,
                      rank: model.kvLoraRank ?? 512,
                      rope: model.qkRopeHeadDim ?? 64,
                    })}
                  </p>
                ) : (
                  <GqaDiagram attnHeads={model.numAttentionHeads} kvHeads={model.numKeyValueHeads} />
                )}
              </div>
            </div>

            {/* Right: live MHA vs GQA vs MQA vs MLA comparator */}
            <div className="space-y-3 lg:col-span-7">
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 sm:grid-cols-3">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="learn-m2-ctx" className="uppercase tracking-wide text-slate-400">
                      {t("learn.m2.ctx")}
                    </label>
                    <span className="font-mono font-semibold text-white">{Math.round(effectiveM2Ctx / 1024)}k</span>
                  </div>
                  <input
                    id="learn-m2-ctx"
                    type="range"
                    min={2048}
                    max={maxCtxForModel}
                    step={2048}
                    value={effectiveM2Ctx}
                    onChange={(e) => setM2Ctx(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="learn-m2-users" className="uppercase tracking-wide text-slate-400">
                      {t("learn.m2.users")}
                    </label>
                    <span className="font-mono font-semibold text-white">{m2Users}</span>
                  </div>
                  <input
                    id="learn-m2-users"
                    type="range"
                    min={1}
                    max={32}
                    step={1}
                    value={m2Users}
                    onChange={(e) => setM2Users(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-500"
                  />
                </div>
                <ControlGroup label={t("learn.m2.kvPrec")}>
                  <Segmented<"fp16" | "fp8">
                    size="sm"
                    value={m2KvDtype}
                    onChange={setM2KvDtype}
                    options={[
                      { value: "fp16", label: "FP16" },
                      { value: "fp8", label: "FP8" },
                    ]}
                  />
                </ControlGroup>
              </div>

              <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {t("learn.m2.compareTitle", { layers: model.numLayers })}
                  </span>
                  <Badge tone="good">{attnKind.toUpperCase()}</Badge>
                </div>

                <HBars
                  items={attnRows.map((r) => ({
                    label: `${r.variant.toUpperCase()}${r.isActual ? ` · ${t("learn.m2.actual")}` : ""}`,
                    value: r.kvGiB,
                    valueLabel: `${formatGiB(r.kvGiB)} (${formatBytes(r.bytesPerToken)} / tok · ${r.savingVsMha.toFixed(1)}×)`,
                    color: r.isActual ? GREEN : r.variant === "mha" ? RED : COBALT,
                    highlight: r.isActual,
                  }))}
                />

                <div className="mt-3 rounded-lg bg-ink-900/70 px-3 py-2 font-mono text-[11px] text-slate-300 ring-1 ring-white/5">
                  <span className="text-slate-400">{t("learn.formula")}: </span>
                  {usesMla(model)
                    ? `KV/tok = L (${model.numLayers}) × (d_c ${model.kvLoraRank} + d_rope ${model.qkRopeHeadDim}) × ${m2KvDtype === "fp8" ? 1 : 2} B`
                    : `KV/tok = 2 × L (${model.numLayers}) × kv_heads (${model.numKeyValueHeads}) × d_head (${headDim}) × ${m2KvDtype === "fp8" ? 1 : 2} B`}
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="3" title={t("learn.m3.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m3.lead")}</p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: block schematic + exact param distribution */}
            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium uppercase tracking-wide text-slate-400">{t("learn.m3.paramTitle")}</span>
                  <span className="font-mono text-slate-400">{t("learn.m3.blockCaption", { layers: stack.layers })}</span>
                </div>
                <Donut
                  size={132}
                  thickness={20}
                  centerTop={formatParams(stack.totalParams)}
                  centerBottom={`${stack.layers}L`}
                  segments={[
                    { label: t("anatomy.params.embeddings"), value: stack.dist.embeddings, color: GREEN, sub: formatParams(stack.dist.embeddings) },
                    { label: t("anatomy.params.attention"), value: stack.dist.attention, color: COBALT, sub: formatParams(stack.dist.attention) },
                    {
                      label: stack.dist.ffnLabel === "experts" ? t("anatomy.params.experts") : t("anatomy.params.mlp"),
                      value: stack.dist.ffn,
                      color: AMBER,
                      sub: formatParams(stack.dist.ffn),
                    },
                  ]}
                />
              </div>

              <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div className="flex flex-wrap items-center justify-center gap-1.5 font-mono text-[11px]">
                  {[
                    "RMSNorm",
                    usesMla(model) ? "MLA" : `GQA (${model.numAttentionHeads}/${model.numKeyValueHeads})`,
                    "+ Residual",
                    "RMSNorm",
                    stack.isMoE ? `MoE (${stack.expertsPerToken}/${stack.numExperts})` : "SwiGLU FFN",
                    "+ Residual",
                  ].map((node, i, arr) => (
                    <span key={i} className="inline-flex items-center gap-1.5">
                      <span
                        className="rounded-lg px-2 py-1 ring-1 ring-white/10"
                        style={{
                          backgroundColor:
                            i === 1 ? tint(COBALT, 16) : i === 4 ? tint(AMBER, 16) : "rgba(255,255,255,0.04)",
                          color: i === 1 ? COBALT_TEXT : i === 4 ? AMBER_TEXT : undefined,
                        }}
                      >
                        {node}
                      </span>
                      {i < arr.length - 1 && <span className="text-slate-500">→</span>}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: interactive MoE batch routing simulator */}
            <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-7">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="learn-m3-batch" className="font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m3.batch")}
                </label>
                <span className="font-mono text-sm font-semibold text-white">{m3Batch}</span>
              </div>
              <input
                id="learn-m3-batch"
                type="range"
                min={1}
                max={64}
                step={1}
                value={m3Batch}
                onChange={(e) => setM3Batch(Number(e.target.value))}
                className="w-full accent-brand-500"
              />

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <Stat label={t("learn.m3.resident")} value={formatGiB(stack.residentGiB)} sub={precision.toUpperCase()} />
                <Stat
                  label={t("learn.m3.readStep")}
                  value={formatGiB(stack.readPerStepGiB)}
                  sub={`${(stack.paramsReadShare * 100).toFixed(0)}%`}
                  accent={stack.isMoE && stack.paramsReadShare < 0.5}
                />
                <Stat label={t("learn.m3.activeTok")} value={formatParams(stack.activePerToken)} />
                <Stat
                  label={t("learn.m3.touched")}
                  value={stack.isMoE ? `${Math.round(stack.touchedExperts)} / ${stack.numExperts}` : "100%"}
                  sub={`${(stack.touchedExpertFraction * 100).toFixed(1)}%`}
                />
              </div>

              {stack.isMoE ? (
                <div>
                  <div className="mb-2 text-xs text-slate-400">
                    {t("learn.m3.moeGridTitle", { k: stack.expertsPerToken, e: stack.numExperts })}
                  </div>
                  <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>
                    {Array.from({ length: Math.min(stack.numExperts, 64) }, (_, idx) => {
                      const litCount = Math.round(stack.touchedExpertFraction * Math.min(stack.numExperts, 64));
                      const active = idx < litCount;
                      return (
                        <span
                          key={idx}
                          className="h-3 rounded-[3px] transition-colors"
                          style={{
                            backgroundColor: active ? AMBER : "rgba(255,255,255,0.07)",
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-3 rounded-lg bg-ink-900/70 px-3 py-2 font-mono text-[11px] text-slate-300 ring-1 ring-white/5">
                    <span className="text-slate-400">{t("learn.formula")}: </span>
                    P(touched) = 1 − (1 − {stack.expertsPerToken}/{stack.numExperts})^{m3Batch} ={" "}
                    {(stack.touchedExpertFraction * 100).toFixed(1)}%
                  </div>
                </div>
              ) : (
                <p className="rounded-lg bg-ink-900/70 p-3 text-xs leading-relaxed text-slate-300 ring-1 ring-white/10">
                  {t("learn.m3.denseNote", { model: model.displayName })}
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      {step === 4 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="4" title={t("learn.m4.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m4.lead")}</p>

          {!roof.fitsOneGpu && (
            <div className="mb-3 rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
              {t("learn.m4.multiGpuNote", { n: roof.gpusUsed, gpu: gpu.name })}
            </div>
          )}

          {/* Sliders */}
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="learn-m4-prompt" className="uppercase tracking-wide text-slate-400">
                  {t("learn.m4.promptLen")}
                </label>
                <span className="font-mono font-semibold text-white">{formatInt(m4Prompt)}</span>
              </div>
              <input
                id="learn-m4-prompt"
                type="range"
                min={128}
                max={16384}
                step={128}
                value={m4Prompt}
                onChange={(e) => {
                  setM4Prompt(Number(e.target.value));
                  setM4GenTokens(0);
                }}
                className="mt-2 w-full accent-brand-500"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="learn-m4-batch" className="uppercase tracking-wide text-slate-400">
                  {t("learn.m4.batch")}
                </label>
                <span className="font-mono font-semibold text-white">{m4Batch}</span>
              </div>
              <input
                id="learn-m4-batch"
                type="range"
                min={1}
                max={64}
                step={1}
                value={m4Batch}
                onChange={(e) => setM4Batch(Number(e.target.value))}
                className="mt-2 w-full accent-brand-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Phase 1: Prefill */}
            <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m4.prefillPhase")}
                </span>
                <Badge tone={roof.prefill.bound === "compute" ? "warn" : "good"}>
                  {t(roof.prefill.bound === "compute" ? "learn.m4.boundCompute" : "learn.m4.boundMemory")}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Stat
                  label={t("learn.m4.ttft")}
                  value={roof.prefill.seconds < 1 ? `${(roof.prefill.seconds * 1000).toFixed(0)} ms` : `${roof.prefill.seconds.toFixed(2)} s`}
                />
                <Stat label={t("learn.m4.flops")} value={`${(roof.prefillFlopsTotal / 1e12).toFixed(2)} TFLOPs`} />
                <Stat
                  label={t("learn.m4.intensity")}
                  value={`${roof.prefillIntensity.toFixed(0)} FLOPs/B`}
                  sub={t("learn.m4.ridge", { ridge: Math.round(roof.ridgeFlopsPerByte) })}
                />
                <Stat label={t("learn.m4.stepRead")} value={formatGiB(roof.prefillBytesRead / 1024 ** 3)} />
              </div>
            </div>

            {/* Phase 2: Decode */}
            <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m4.decodePhase")}
                </span>
                <Badge tone={roof.decodeAtBatch.bound === "compute" ? "warn" : "good"}>
                  {t(roof.decodeAtBatch.bound === "compute" ? "learn.m4.boundCompute" : "learn.m4.boundMemory")}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Stat
                  label={t("learn.m4.perUser")}
                  value={`${roof.decodeAtBatch.perUser.toFixed(1)} tok/s`}
                  sub={`${roof.decodeAtBatch.stepMs.toFixed(1)} ms / tok`}
                  accent
                />
                <Stat label={t("learn.m4.totalTps")} value={`${roof.decodeAtBatch.total.toFixed(0)} tok/s`} sub={`batch ${m4Batch}`} />
                <Stat
                  label={t("learn.m4.intensity")}
                  value={`${roof.decodeIntensity.toFixed(1)} FLOPs/B`}
                  sub={t("learn.m4.ridge", { ridge: Math.round(roof.ridgeFlopsPerByte) })}
                />
                <Stat label={t("learn.m4.stepRead")} value={formatGiB(roof.decodeBytesPerStep / 1024 ** 3)} />
              </div>
            </div>
          </div>

          {/* Autoregression token stepper + throughput curve */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-2.5 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m4.stepSimTitle")}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setM4GenTokens((n) => n + 1)}
                    className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-medium text-onbrand transition hover:bg-brand-500"
                  >
                    {t("learn.m4.stepAdd")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setM4GenTokens(0)}
                    className="rounded-lg bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-white/10 transition hover:bg-white/10"
                  >
                    {t("learn.m4.stepReset")}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 font-mono text-[11px]">
                <span className="rounded-md px-2 py-0.5 ring-1" style={{ backgroundColor: tint(COBALT, 16), borderColor: tint(COBALT, 40), color: COBALT_TEXT }}>
                  prompt ({formatInt(m4Prompt)})
                </span>
                {Array.from({ length: Math.min(m4GenTokens, 24) }, (_, idx) => (
                  <span
                    key={idx}
                    className="rounded-md px-1.5 py-0.5 ring-1"
                    style={{ backgroundColor: tint(GREEN, 16), borderColor: tint(GREEN, 40), color: GREEN_TEXT }}
                  >
                    +{idx + 1}
                  </span>
                ))}
                {m4GenTokens > 24 && <span className="self-center text-slate-400">… +{m4GenTokens}</span>}
              </div>
              <p className="text-xs text-slate-300">
                {t("learn.m4.stepStatus", {
                  gen: m4GenTokens,
                  seq: formatInt(effectiveM4Seq),
                  kv: formatGiB(roof.seqKvGiB),
                })}
              </p>
            </div>

            <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-7">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium uppercase tracking-wide text-slate-400">{t("learn.m4.curveTitle")}</span>
                <span className="text-[11px] text-slate-400">
                  {roof.crossoverBatch
                    ? t("learn.m4.crossover", { b: roof.crossoverBatch })
                    : t("learn.m4.stillMem")}
                </span>
              </div>
              <LineChart
                series={[{ points: roof.curve.map((p) => ({ x: p.batch, y: p.total })), color: COBALT }]}
                xMax={128}
                yMax={Math.max(...roof.curve.map((p) => p.total), 1) * 1.08}
                height={145}
                xTicks={[1, 16, 32, 64, 128]}
                formatX={(x) => `${Math.round(x)}`}
                formatY={(y) => `${Math.round(y)}`}
              />
            </div>
          </div>
        </Card>
      )}

      {step === 5 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="5" title={t("learn.m5.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m5.lead")}</p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Controls */}
            <div className="space-y-4 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="learn-m5-temp" className="uppercase tracking-wide text-slate-400">
                    {t("learn.m5.temp")}
                  </label>
                  <span className="font-mono font-semibold text-white">{temp.toFixed(2)}</span>
                </div>
                <input
                  id="learn-m5-temp"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={temp}
                  onChange={(e) => setTemp(Number(e.target.value))}
                  className="mt-2 w-full accent-brand-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="learn-m5-topk" className="uppercase tracking-wide text-slate-400">
                    {t("learn.m5.topk")}
                  </label>
                  <span className="font-mono font-semibold text-white">{topK}</span>
                </div>
                <input
                  id="learn-m5-topk"
                  type="range"
                  min={1}
                  max={SAMPLE_LOGITS.length}
                  step={1}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="mt-2 w-full accent-brand-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="learn-m5-topp" className="uppercase tracking-wide text-slate-400">
                    {t("learn.m5.topp")}
                  </label>
                  <span className="font-mono font-semibold text-white">{topP.toFixed(2)}</span>
                </div>
                <input
                  id="learn-m5-topp"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={topP}
                  onChange={(e) => setTopP(Number(e.target.value))}
                  className="mt-2 w-full accent-brand-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <Stat label={t("learn.m5.entropy")} value={`${sampling.entropyBits.toFixed(2)} b`} />
                <Stat label={t("learn.m5.perplexity")} value={sampling.perplexity.toFixed(2)} />
                <Stat label={t("learn.m5.kept")} value={`${sampling.keptCount} / ${SAMPLE_LOGITS.length}`} />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraws((prev) => [drawFromDistribution(sampling.tokens, Math.random()), ...prev].slice(0, 10))}
                  className="rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-onbrand transition hover:bg-brand-500"
                >
                  {t("learn.m5.draw")}
                </button>
                {draws.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraws([])}
                    className="rounded-xl bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 ring-1 ring-white/10 hover:bg-white/10"
                  >
                    {t("learn.m5.clear")}
                  </button>
                )}
              </div>
              {draws.length > 0 && (
                <div className="text-xs text-slate-400">
                  {t("learn.m5.draws")}:{" "}
                  <span className="font-mono text-white">{draws.join(" · ")}</span>
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-slate-400">{t("learn.m5.disclaimer")}</p>
            </div>

            {/* Exact probability bars */}
            <div className="space-y-2.5 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-7">
              {sampling.tokens.map((tok, i) => (
                <div key={tok.token} className={tok.kept ? "" : "opacity-50"}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-mono">
                      <span className={tok.kept ? "font-semibold text-white" : "line-through text-slate-400"}>
                        {tok.token}
                      </span>
                      <span className="text-[11px] text-slate-500">z={tok.logit.toFixed(1)}</span>
                      {tok.droppedBy === "topk" && <span className="text-[10px] text-warn">{t("learn.m5.droppedK")}</span>}
                      {tok.droppedBy === "topp" && <span className="text-[10px] text-warn">{t("learn.m5.droppedP")}</span>}
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {(tok.finalProb * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${tok.finalProb * 100}%`,
                        backgroundColor: i === 0 ? GREEN : tok.kept ? COBALT : GREY,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="mt-3 rounded-lg bg-ink-900/70 px-3 py-2 font-mono text-[11px] text-slate-300 ring-1 ring-white/5">
                <span className="text-slate-400">{t("learn.formula")}: </span>
                p_i = exp(z_i / T) / Σ exp(z_j / T) · H = −Σ p_i log₂(p_i) = {sampling.entropyBits.toFixed(2)} bits
              </div>
            </div>
          </div>
        </Card>
      )}

      {step === 6 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="6" title={t("learn.m6.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m6.lead")}</p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: bit layout + controls */}
            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-400">
                  {t("learn.m6.bitsTitle")}
                </div>
                <div className="space-y-2.5">
                  {BIT_FORMATS.map((fmt) => {
                    const active = fmt.dtype === precision;
                    return (
                      <button
                        key={fmt.dtype}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPrecision(fmt.dtype)}
                        className={
                          "w-full rounded-xl p-2.5 text-left ring-1 transition " +
                          (active ? "bg-brand-600/15 ring-brand-500/60" : "bg-ink-900/50 ring-white/10 hover:bg-white/5")
                        }
                      >
                        <div className="mb-1.5 flex items-baseline justify-between text-xs">
                          <span className="font-semibold text-white">{fmt.label}</span>
                          <span className="font-mono text-slate-400">{fmt.effectiveBits} bits</span>
                        </div>
                        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-ink-800">
                          {fmt.signBits > 0 && (
                            <div style={{ width: `${(fmt.signBits / 16) * 100}%`, backgroundColor: RED }} title="Sign" />
                          )}
                          {fmt.expBits > 0 && (
                            <div style={{ width: `${(fmt.expBits / 16) * 100}%`, backgroundColor: AMBER }} title="Exponent" />
                          )}
                          <div style={{ width: `${(fmt.mantissaBits / 16) * 100}%`, backgroundColor: COBALT }} title="Mantissa / Int" />
                          {fmt.scaleOverheadBits > 0 && (
                            <div style={{ width: `${(Math.max(0.5, fmt.scaleOverheadBits) / 16) * 100}%`, backgroundColor: PURPLE }} title="Group scale" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="learn-m6-ctx" className="uppercase tracking-wide text-slate-400">
                      {t("learn.m2.ctx")}
                    </label>
                    <span className="font-mono font-semibold text-white">{Math.round(effectiveM6Ctx / 1024)}k</span>
                  </div>
                  <input
                    id="learn-m6-ctx"
                    type="range"
                    min={2048}
                    max={maxCtxForModel}
                    step={2048}
                    value={effectiveM6Ctx}
                    onChange={(e) => setM6Ctx(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="learn-m6-users" className="uppercase tracking-wide text-slate-400">
                      {t("learn.m2.users")}
                    </label>
                    <span className="font-mono font-semibold text-white">{m6Users}</span>
                  </div>
                  <input
                    id="learn-m6-users"
                    type="range"
                    min={1}
                    max={32}
                    step={1}
                    value={m6Users}
                    onChange={(e) => setM6Users(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-500"
                  />
                </div>
                <ControlGroup label={t("learn.m2.kvPrec")}>
                  <Segmented<"fp16" | "fp8">
                    size="sm"
                    value={m6KvDtype}
                    onChange={setM6KvDtype}
                    options={[
                      { value: "fp16", label: "FP16" },
                      { value: "fp8", label: "FP8" },
                    ]}
                  />
                </ControlGroup>
              </div>
            </div>

            {/* Right: live VRAM stacked budget against GPU */}
            <div className="space-y-4 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 lg:col-span-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {t("learn.m6.budgetTitle", { gpu: gpu.name })}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-bold tabular-nums text-white">{formatGiB(budget.calc.totalGiB)}</span>
                    <span className="text-xs text-slate-400">
                      / {t("learn.m6.usable", { n: formatGiB(budget.gpuUsableGiB) })}
                    </span>
                  </div>
                </div>
                <Badge tone={budget.fits ? "good" : "bad"}>
                  {budget.fits
                    ? t("learn.m6.fits")
                    : budget.minGpus
                      ? `${t("learn.m6.overflow")} · ${t("learn.m6.minGpus", { n: budget.minGpus })}`
                      : t("learn.m6.overflow")}
                </Badge>
              </div>

              {/* Stacked bar scaled to max(total, usable) */}
              {(() => {
                const denom = Math.max(budget.calc.totalGiB, budget.gpuUsableGiB, 1);
                const segs = [
                  { label: t("learn.m6.weights"), v: budget.calc.weightsGiB, c: COBALT },
                  { label: t("learn.m6.kv"), v: budget.calc.kvCacheGiB, c: GREEN },
                  { label: t("learn.m6.act"), v: budget.calc.activationsGiB, c: AMBER },
                  { label: t("learn.m6.rt"), v: budget.calc.runtimeGiB, c: PURPLE },
                ];
                return (
                  <div className="space-y-2">
                    <div className="relative h-5 w-full overflow-hidden rounded-full bg-ink-800">
                      <div className="flex h-full w-full">
                        {segs.map((s) => (
                          <div
                            key={s.label}
                            style={{ width: `${(s.v / denom) * 100}%`, backgroundColor: s.c }}
                            title={`${s.label}: ${formatGiB(s.v)}`}
                          />
                        ))}
                      </div>
                      {/* Usable GPU ceiling line */}
                      <div
                        className="absolute inset-y-0 w-0.5"
                        style={{
                          left: `${Math.min(100, (budget.gpuUsableGiB / denom) * 100)}%`,
                          backgroundColor: budget.fits ? GREEN_TEXT : RED_TEXT,
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                      {segs.map((s) => (
                        <span key={s.label} className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.c }} />
                          <span>{s.label}:</span>
                          <span className="font-mono font-semibold text-white">{formatGiB(s.v)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-3 gap-2.5">
                <Stat label={t("learn.m6.compression")} value={`${budget.weightCompression.toFixed(2)}×`} sub={`${formatGiB(budget.bf16WeightsGiB)} → ${formatGiB(budget.calc.weightsGiB)}`} />
                <Stat label={t("learn.m6.maxUsers")} value={formatInt(budget.maxUsers)} accent={budget.maxUsers > 0} />
                <Stat label={t("learn.m6.kvShare")} value={`${(budget.kvShareOfTotal * 100).toFixed(1)}%`} />
              </div>

              {/* Direct handoff links to the full LLMScale tools */}
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={calcUrl}
                  onClick={() => track("learn_cta", { place: "budget", step })}
                  className="inline-flex items-center rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-onbrand no-underline shadow-lg shadow-brand-600/30 transition hover:bg-brand-500"
                >
                  {t("learn.m6.openCalc")} →
                </a>
                <a
                  href={anatomyUrl}
                  className="inline-flex items-center rounded-xl bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/10"
                >
                  {t("learn.m6.openAnatomy")}
                </a>
                <a
                  href={vllmUrl}
                  className="inline-flex items-center rounded-xl bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/10"
                >
                  {t("learn.m6.openVllm")}
                </a>
              </div>
            </div>
          </div>
        </Card>
      )}

      {step === 7 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle step="7" title={t("learn.m7.title")} />
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-300">{t("learn.m7.lead")}</p>

          {/* Controls */}
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10 sm:grid-cols-3">
            <ControlGroup label={t("learn.m7.gpuCount")}>
              <Segmented<string>
                size="sm"
                value={String(m7Gpus)}
                onChange={(v) => setM7Gpus(Number(v) as LabGpuCount)}
                options={LAB_GPU_COUNTS.map((n) => ({ value: String(n), label: `${n}× GPU` }))}
              />
            </ControlGroup>
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="learn-m7-ctx" className="uppercase tracking-wide text-slate-400">
                  {t("learn.m2.ctx")}
                </label>
                <span className="font-mono font-semibold text-white">{Math.round(effectiveM7Ctx / 1024)}k</span>
              </div>
              <input
                id="learn-m7-ctx"
                type="range"
                min={2048}
                max={maxCtxForModel}
                step={2048}
                value={effectiveM7Ctx}
                onChange={(e) => setM7Ctx(Number(e.target.value))}
                className="mt-2 w-full accent-brand-500"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="learn-m7-users" className="uppercase tracking-wide text-slate-400">
                  {t("learn.m2.users")}
                </label>
                <span className="font-mono font-semibold text-white">{m7Users}</span>
              </div>
              <input
                id="learn-m7-users"
                type="range"
                min={1}
                max={32}
                step={1}
                value={m7Users}
                onChange={(e) => setM7Users(Number(e.target.value))}
                className="mt-2 w-full accent-brand-500"
              />
            </div>
          </div>

          {/* Summary stats */}
          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Stat
              label={t("learn.m7.link")}
              value={`${parallel.allReducePerCallMs.toFixed(3)} ms / call`}
              sub={t(parallel.isFastLink ? "learn.m7.linkFast" : "learn.m7.linkPcie")}
              accent={parallel.isFastLink}
            />
            <Stat
              label={t("learn.m7.tpSync")}
              value={`${parallel.tpSyncPerStepMs.toFixed(2)} ms / tok`}
              sub={`2 × ${model.numLayers}L × ${parallel.allReducePerCallMs.toFixed(3)} ms`}
            />
            <Stat
              label={t("learn.m7.best")}
              value={parallel.best ? parallel.best.label : t("learn.m7.noneFits")}
              sub={
                parallel.best
                  ? `${formatGiB(parallel.best.perGpuGiB)} / GPU · ${parallel.best.perUserTps.toFixed(1)} tok/s`
                  : `${m7Gpus}× ${gpu.name}`
              }
              accent={Boolean(parallel.best)}
            />
          </div>

          {/* Valid layout comparison table */}
          <div className="rounded-xl bg-ink-850/60 p-4 ring-1 ring-white/10">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                {t("learn.m7.tableTitle", { n: m7Gpus, gpu: gpu.name })}
              </span>
              <span className="text-[11px] text-slate-400">
                {t("learn.m6.usable", { n: formatGiB(parallel.gpuUsableGiB) })}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wide text-slate-400">
                    <th className="py-2 pe-3 font-medium">{t("learn.m7.colLayout")}</th>
                    <th className="py-2 pe-3 font-medium">{t("learn.m7.colMem")}</th>
                    <th className="py-2 pe-3 font-medium">{t("learn.m7.colUsers")}</th>
                    <th className="py-2 pe-3 font-medium">{t("learn.m7.colSpeed")}</th>
                    <th className="py-2 font-medium">{t("learn.m7.colFlags")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {parallel.layouts.slice(0, 8).map((row) => {
                    const utilPct = Math.min(100, (row.perGpuGiB / Math.max(parallel.gpuUsableGiB, 1)) * 100);
                    return (
                      <tr key={row.label} className={row.fits ? "" : "opacity-55"}>
                        <td className="py-2.5 pe-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-white">{row.label}</span>
                            {row === parallel.best && <Badge tone="good">{t("learn.m7.recommended")}</Badge>}
                            {row.kvReplicated && <Badge tone="warn">{t("learn.m7.kvRep")}</Badge>}
                          </div>
                        </td>
                        <td className="py-2.5 pe-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-16 overflow-hidden rounded-full bg-ink-800">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${utilPct}%`, backgroundColor: row.fits ? GREEN : RED }}
                              />
                            </div>
                            <span className="font-mono tabular-nums text-slate-200">{formatGiB(row.perGpuGiB)}</span>
                          </div>
                        </td>
                        <td className="py-2.5 pe-3 font-mono tabular-nums text-slate-200">
                          {row.fits ? formatInt(row.maxUsers) : "—"}
                        </td>
                        <td className="py-2.5 pe-3 font-mono tabular-nums text-slate-200">
                          {row.fits ? `${row.perUserTps.toFixed(1)} tok/s` : "—"}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-slate-400">
                          {row.flags || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-3 rounded-lg bg-ink-900/70 px-3 py-2 font-mono text-[11px] text-slate-300 ring-1 ring-white/5">
              <span className="text-slate-400">{t("learn.formula")}: </span>
              TP sync = 2 × L ({model.numLayers}) × all_reduce ({parallel.allReducePerCallMs.toFixed(3)} ms) ={" "}
              {parallel.tpSyncPerStepMs.toFixed(2)} ms/step · GPUs = TP × PP × DP
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={vllmMultiUrl}
                className="inline-flex items-center rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-onbrand no-underline shadow-lg shadow-brand-600/30 transition hover:bg-brand-500"
              >
                {t("learn.m6.openVllm")} ({m7Gpus}×) →
              </a>
              <a
                href={planUrl}
                className="inline-flex items-center rounded-xl bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/10"
              >
                {t("learn.m7.openPlan")}
              </a>
            </div>
          </div>
        </Card>
      )}

      {/* Prev / Next sequential bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1) as StepId)}
          className="rounded-xl bg-ink-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 ring-1 ring-white/10 transition hover:bg-white/5 disabled:opacity-40"
        >
          ← {t("learn.nav.prev")}
        </button>
        <span className="font-mono text-xs text-slate-400">
          {step} / {STEPS.length}
        </span>
        <button
          type="button"
          disabled={step === STEPS.length}
          onClick={() => setStep((s) => Math.min(STEPS.length, s + 1) as StepId)}
          className="rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-onbrand transition hover:bg-brand-500 disabled:opacity-40"
        >
          {t("learn.nav.next")} →
        </button>
      </div>
    </div>
  );
}
