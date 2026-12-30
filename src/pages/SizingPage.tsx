import { modelPageFile } from "../lib/staticPages";
import { StaticPageLink } from "../components/StaticPageLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { calculate, type ModelArch } from "../lib/calc";
import { batchFor, GPUS, servingShare } from "../lib/gpus";
import { placeholderArch, resolveModel } from "../lib/hf";
import { findKnownByHfId, HERO_MODEL_ID, HERO_MODEL_TYPE } from "../lib/models";
import { decodeState, encodeState, isBlankStart, DEFAULT_STATE, type AppState } from "../lib/urlState";
import { track } from "../lib/analytics";
import { useLang } from "../lib/i18n";
import { langHome } from "../lib/langPath";
import { ModelPicker, type ResolvedMeta } from "../components/ModelPicker";
import { Controls } from "../components/Controls";
import { Results } from "../components/Results";
import { GpuFit } from "../components/GpuFit";
import { WeightsFit } from "../components/WeightsFit";
import { Card } from "../components/ui";

const HERO = findKnownByHfId(HERO_MODEL_ID)!;

/** A quiet link to the same model on another page, in the ghost-button style. */
const SIDE_LINK =
  "rounded-xl px-3 py-1.5 text-xs font-medium text-slate-300 ring-1 ring-control outline-none transition hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-500";

function initialState(): AppState {
  const fromUrl = decodeState(window.location.search);
  // A link written before the URL carried a field decodes without it — a MoE
  // preset as dense, a Gemma as every layer at full context. Its bundled entry
  // still knows them.
  if (fromUrl.arch && fromUrl.hfId) {
    const known = findKnownByHfId(fromUrl.hfId);
    if (known) {
      const fill: Partial<ModelArch> = {};
      for (const k of ["activeParams", "vocabSize", "tieEmbeddings", "slidingLayers", "slidingWindow", "numExperts", "expertsPerToken", "maxContext", "moeIntermediateSize"] as const) {
        if (fromUrl.arch[k] === undefined && known[k] !== undefined) (fill as Record<string, unknown>)[k] = known[k];
      }
      fromUrl.arch = { ...fromUrl.arch, ...fill };
    }
  }
  // No seeding on a bare visit. The page used to open on a hero model and an
  // H200, which meant every visitor — and every crawler that runs JavaScript —
  // emitted a model and a device nobody had chosen. Roughly 60% of sessions
  // ended on those two values, so the analytics could not tell a deliberate
  // pick of them from someone who never touched a control. A shared link still
  // arrives fully populated; only the empty entry is empty.
  return { ...DEFAULT_STATE, ...fromUrl };
}

export function SizingPage() {
  const { t, lang } = useLang();
  const [state, setState] = useState<AppState>(initialState);
  // Interaction-sourced telemetry. A value the app writes itself can never
  // reach these, which is the whole point: the report reads intent instead of
  // inferring it from whatever state happened to be in the URL last.
  const activated = useRef(false);
  function markActivated(what: "model" | "device") {
    if (activated.current) return;
    activated.current = true;
    track("activated", { what });
  }
  const [meta, setMeta] = useState<ResolvedMeta | null>(
    state.hfId === HERO.hfId ? { source: "bundled", gated: HERO.gated ?? false, modelType: HERO_MODEL_TYPE } : null
  );
  // Whether the *original* URL pinned precision explicitly. Captured on first
  // render, before the encode effect rewrites the query string with defaults —
  // so a bare `?m=<model>` link still gets its detected quant auto-applied,
  // while a shared estimate that set wd/kd keeps the user's choice.
  const urlPinned = useRef({
    wd: new URLSearchParams(window.location.search).has("wd"),
    kd: new URLSearchParams(window.location.search).has("kd"),
  }).current;

  useEffect(() => {
    if (state.hfId) {
      resolveModel(state.hfId).then((r) => {
        // A reload or a full link already carries the architecture, so only the badges
        // and warnings are read for it — unless the read disagrees on whether there is
        // an architecture at all (the Hub out of reach, or a placeholder in the link).
        if (!state.arch || !r.arch === !!state.arch.placeholder) {
          const read: ResolvedMeta = {
            source: r.source, gated: r.gated, modelType: r.modelType, isMoE: r.isMoE,
            tags: r.tags, pipelineTag: r.pipelineTag, weightDtype: r.weightDtype, kvDtype: r.kvDtype, warningKey: r.warningKey,
            security: r.security,
          };
          // Still the opening value: no other model was picked while this one was read.
          setMeta((m) => (m === meta ? read : m));
        }
        const arch = r.arch ?? placeholderArch(r.numParams);
        setState((s) => (s.arch ? s : {
          ...s,
          arch,
          ...(r.weightDtype && !urlPinned.wd ? { weightDtype: r.weightDtype } : {}),
          ...(r.kvDtype && !urlPinned.kd ? { kvDtype: r.kvDtype } : {}),
        }));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fired once per load, before anything is picked, so the report has an honest
  // denominator: how many arrivals saw the empty page at all. Without it a drop
  // in model events is unreadable — fewer crawlers and fewer humans look alike.
  useEffect(() => {
    const s0 = initialState();
    track("landed", { start: isBlankStart(s0) ? "blank" : "shared" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const qs = encodeState(state);
    window.history.replaceState(null, "", `${window.location.pathname}?${qs}`);
  }, [state]);

  const patch = (p: Partial<AppState>) => setState((s) => ({ ...s, ...p }));

  function onGpu(id: string) {
    markActivated("device");
    // The model side has had `model-view` since the beginning; the
    // device side had nothing, which is why the report was reduced
    // to inferring device choice from the URL. Every path that
    // changes the device funnels through here — the grid, the
    // dropdown, the category chips and the recommendation buttons.
    if (id !== state.gpuId) track("device-select", { device: id });
    patch({ gpuId: id, migId: "" });
  }

  const result = useMemo(() => {
    if (!state.arch) return null;
    // The overhead follows the batch vLLM profiles with on the chosen card; with
    // none chosen yet, a card under 70 GiB's.
    const gpu = GPUS.find((g) => g.id === state.gpuId);
    return calculate({
      arch: state.arch, weightDtype: state.weightDtype, kvDtype: state.kvDtype,
      contextLength: state.contextLength, concurrency: state.concurrency,
      batch: gpu ? batchFor(gpu, state.migId, servingShare(gpu, state.gpuUtil)) : undefined,
    });
  }, [state]);

  // The card the overhead was sized for; a MIG slice by its own name, as it batches
  // differently from the whole card (gpus.ts, batchFor).
  const cardName = GPUS.find((g) => g.id === state.gpuId)?.name;

  // A preset has a static page of its own (scripts/genPages.ts); point to it.
  const known = state.hfId ? findKnownByHfId(state.hfId) : undefined;
  const home = langHome(import.meta.env.BASE_URL, lang);
  const modelQuery = `?m=${encodeURIComponent(state.hfId).replace(/%2F/g, "/")}`;

  return (
    <div>
      <p className="mb-6 max-w-2xl text-sm text-slate-400">
        {t("header.subtitle", { ctx: t("header.subtitle.ctx"), users: t("header.subtitle.users") })}
      </p>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card className={"p-5 relative z-30" + (state.arch ? "" : " ring-1 ring-brand-500/60")}>
            <ModelPicker
              hfId={state.hfId}
              arch={state.arch}
              meta={meta}
              onModel={(hfId, arch, m) => {
                markActivated("model");
                patch({
                  hfId,
                  arch,
                  ...(m?.weightDtype ? { weightDtype: m.weightDtype } : {}),
                  ...(m?.kvDtype ? { kvDtype: m.kvDtype } : {}),
                });
                setMeta(m ?? null);
              }}
            />
            {state.hfId && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {/* The same model, read two other ways. Only for a Hub model: a
                    hand-entered architecture has no config.json to read. */}
                <a href={`${home}config.html${modelQuery}`} className={SIDE_LINK}>
                  {t("model.link.config")}
                </a>
                <a href={`${home}anatomy.html${modelQuery}`} className={SIDE_LINK}>
                  {t("model.link.anatomy")}
                </a>
                {/* The brief starts the server this page counts, so it takes its KV precision. */}
                <a href={`${home}serving.html${modelQuery}&kd=${state.kvDtype}`} className={SIDE_LINK}>
                  {t("model.link.serving")}
                </a>
                {known && (
                  <span className="ms-1">
                    <StaticPageLink file={modelPageFile(known.id)}>{t("model.page", { name: known.displayName })}</StaticPageLink>
                  </span>
                )}
              </div>
            )}
          </Card>
          <Card className="p-5">
            <Controls
              weightDtype={state.weightDtype}
              kvDtype={state.kvDtype}
              contextLength={state.contextLength}
              concurrency={state.concurrency}
              gpuUtil={state.gpuUtil}
              load={{ prompt: state.loadPrompt, output: state.loadOutput, prefix: state.loadPrefix }}
              hfId={state.hfId}
              maxContext={state.arch?.maxContext}
              ownRuntime={!!state.arch?.ownRuntime}
              onChange={patch}
            />
          </Card>
        </div>

        <div className="space-y-5">
          {/* The empty panel is now the first thing a visitor sees, so it says
              what the tool does rather than only what is missing. The standing
              ring is the whole of the emphasis — no pulse, no motion: this is a
              resting state that repeats on every visit and every refresh. */}
          <Card className={"p-5" + (result ? "" : " ring-1 ring-brand-500/60")}>
            {result ? (
              <>
                {/* A stand-in architecture: say so above its figures, not only beside the picker. */}
                {state.arch?.placeholder && <p className="mb-3 text-xs font-medium text-warn">{t("results.placeholder")}</p>}
                <Results
                  result={result}
                  cardName={cardName && state.migId ? `${cardName} MIG ${state.migId}` : cardName}
                  moe={!!state.arch?.numExperts}
                  ownRuntime={!!state.arch?.ownRuntime}
                  encoderOnly={!!state.arch?.encoderOnly}
                />
              </>
            ) : (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-white">{t("results.empty")}</p>
                <p className="mx-auto mt-2 max-w-sm text-[11.5px] leading-relaxed text-slate-400">
                  {t("results.emptyHint")}
                </p>
              </div>
            )}
          </Card>
          {/* Fitting a card counts the cache and vLLM's overhead: a model on its own code
              is set against each card by its weights alone. */}
          {result && state.arch && (
            <Card className="p-5">
              {state.arch.ownRuntime ? (
                <WeightsFit weightsGiB={result.weightsGiB} gpuId={state.gpuId} onGpu={onGpu} />
              ) : (
                <GpuFit
                  hfId={state.hfId}
                  arch={state.arch}
                  weightDtype={state.weightDtype}
                  kvDtype={state.kvDtype}
                  contextLength={state.contextLength}
                  concurrency={state.concurrency}
                  gpuUtil={state.gpuUtil}
                  load={state.loadPrompt > 0 ? { promptTokens: state.loadPrompt, outputTokens: state.loadOutput, sharedPrefix: state.loadPrefix } : null}
                  totalGiB={result.totalGiB}
                  gpuId={state.gpuId}
                  migId={state.migId}
                  onGpu={onGpu}
                  onMig={(id) => patch({ migId: id, gpuCount: 1 })}
                  gpuCount={state.gpuCount}
                  onGpuCount={(n) => patch({ gpuCount: n, migId: "" })}
                  onWeightDtype={(d) => patch({ weightDtype: d })}
                />
              )}
            </Card>
          )}
        </div>
      </div>

      <Methodology />
    </div>
  );
}

function Methodology() {
  const { t } = useLang();
  const points = [
    { term: t("method.weightsTerm"), text: t("method.weightsText") },
    { term: t("method.kvTerm"), text: t("method.kvText") },
    { term: t("method.overheadTerm"), text: t("method.overheadText") },
  ];
  return (
    <details className="group mt-8 rounded-2xl border border-white/10 bg-ink-900/50 p-5 text-sm text-slate-300">
      <summary className="cursor-pointer list-none font-semibold text-white">
        {t("method.summary")} <span className="text-slate-500 group-open:hidden">▸</span>
        <span className="hidden text-slate-500 group-open:inline">▾</span>
      </summary>
      <div className="mt-3 space-y-3 text-slate-400">
        {points.map((p) => (
          <p key={p.term}>
            <strong className="text-slate-200">{p.term}</strong> {p.text}
          </p>
        ))}
        <p className="text-xs text-slate-500">{t("method.disclaimer")}</p>
      </div>
    </details>
  );
}
