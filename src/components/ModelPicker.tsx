import { useEffect, useRef, useState } from "react";
import type { Dtype, ModelArch } from "../lib/calc";
import {
  placeholderArch,
  resolveModel,
  searchModels,
  type ArchSource,
  type HfSearchResult,
  type HfSecuritySummary,
  type WarningKey,
} from "../lib/hf";
import { KNOWN_MODELS } from "../lib/models";
import { formatParams } from "../lib/format";
import { track } from "../lib/analytics";
import { modelRequest } from "../lib/latest";
import { joinList, useLang } from "../lib/i18n";
import { usesCompressedAttn, usesDsa, usesMla } from "../lib/calc";
import { Badge, Field, NumberInput, SectionTitle, Segmented } from "./ui";
import { HfScanBar } from "./HfScanBar";

type Tab = "search" | "presets" | "custom";

/** Offline fallback: filter the bundled model DB by name/family so the search
 * box still surfaces popular models when Hugging Face is unreachable. */
function localSearch(query: string): HfSearchResult[] {
  const s = query.toLowerCase();
  return KNOWN_MODELS.filter(
    (m) =>
      m.hfId.toLowerCase().includes(s) ||
      m.displayName.toLowerCase().includes(s) ||
      m.family.toLowerCase().includes(s),
  )
    .slice(0, 12)
    .map((m) => ({ id: m.hfId, gated: m.gated }));
}

export interface ResolvedMeta {
  source: ArchSource;
  gated: boolean;
  modelType?: string;
  isMoE?: boolean;
  tags?: string[];
  pipelineTag?: string;
  weightDtype?: Dtype;
  kvDtype?: Dtype;
  warningKey?: WarningKey;
  security?: HfSecuritySummary;
}

export function ModelPicker({
  hfId,
  arch,
  meta,
  onModel,
  hideCustom = false,
  compact = false,
}: {
  hfId: string;
  arch: ModelArch | null;
  meta: ResolvedMeta | null;
  onModel: (hfId: string, arch: ModelArch | null, meta?: ResolvedMeta) => void;
  /** Hide the manual "Custom" tab — used where the page needs real HF data
   * (e.g. Model Anatomy) that a hand-entered arch can't provide. */
  hideCustom?: boolean;
  /** Slim variant for the single-screen dashboard: drops the step heading,
   * puts the tab switch + search on one row, tightens the resolved summary. */
  compact?: boolean;
}) {
  const { t, lang } = useLang();
  const [tab, setTab] = useState<Tab>("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HfSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [offline, setOffline] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  // The loaded model's id as written into `query`; the search effect skips it so
  // the results dropdown doesn't reopen right after a model is selected.
  const pickedId = useRef<string | null>(null);

  // A model also arrives without a pick(): a `?m=` link, a reload, a page's example
  // button. Its name goes in the box all the same. Before the search effect, which
  // has to find it in pickedId. It is also newer than a pick still being read.
  useEffect(() => {
    if (hfId !== pickedId.current) modelRequest.cancel();
    pickedId.current = hfId || null;
    setQuery(hfId);
  }, [hfId]);

  /** The running search is over: no "searching…", and its answer is dropped if it still comes. */
  function endSearch() {
    seq.current++;
    setSearching(false);
  }

  // Debounced HF search.
  useEffect(() => {
    if (tab !== "search") return;
    const q = query.trim();
    if (q === pickedId.current) return;
    if (q.length < 2) {
      setResults([]);
      setOffline(false);
      return;
    }
    const id = ++seq.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const r = await searchModels(q);
        if (id !== seq.current) return;
        setResults(r);
        setOffline(false);
      } catch {
        // HF unreachable / timed out — fall back to the bundled model list.
        if (id !== seq.current) return;
        setResults(localSearch(q));
        setOffline(true);
      } finally {
        if (id === seq.current) setSearching(false);
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      endSearch();
    };
  }, [query, tab]);

  async function pick(id: string) {
    const current = modelRequest.begin();
    setLoadingId(id);
    setError(null);
    try {
      const r = await resolveModel(id);
      if (!current()) return;
      const m: ResolvedMeta = {
        source: r.source,
        gated: r.gated,
        modelType: r.modelType,
        isMoE: r.isMoE,
        tags: r.tags,
        pipelineTag: r.pipelineTag,
        weightDtype: r.weightDtype,
        kvDtype: r.kvDtype,
        warningKey: r.warningKey,
        security: r.security,
      };
      track("model-view", { model: id, source: r.source, moe: Boolean(r.isMoE) });
      if (r.arch) {
        onModel(id, r.arch, m);
      } else {
        // Architecture couldn't be auto-detected (e.g. a GGUF repo or an
        // unknown model). Seed the Custom tab with the best-known param count
        // so the result panel stays populated instead of blanking out.
        const seeded = placeholderArch(r.numParams);
        onModel(id, seeded, m);
        // A page that hides the Custom tab would otherwise open a form it never
        // offered; it shows the resolution warning instead.
        if (!hideCustom) setTab("custom");
      }
      // The box may already hold exactly this id; the effect above would not run again.
      endSearch();
      setResults([]);
      pickedId.current = id;
      setQuery(id);
    } catch {
      if (current()) setError(t("model.search.error"));
    } finally {
      setLoadingId((l) => (l === id ? null : l));
    }
  }

  function setCustom(patch: Partial<ModelArch>) {
    const base: ModelArch = arch ?? {
      numParams: 7e9,
      numLayers: 32,
      hiddenSize: 4096,
      numAttentionHeads: 32,
      numKeyValueHeads: 8,
    };
    // Values typed in are the user's own: no longer a placeholder, and counts read
    // from the old total (speculative layers, lookup tables) no longer apply to a new one.
    const next: ModelArch = { ...base, ...patch, placeholder: undefined };
    if (patch.numParams !== undefined) [next.specParams, next.lookupParams] = [undefined, undefined];
    const m: ResolvedMeta = { source: "partial", gated: false };
    modelRequest.cancel();
    onModel("", next, m);
  }

  const sourceBadge =
    meta?.source === "config" ? (
      <Badge tone="good">{t("model.badge.config")}</Badge>
    ) : meta?.source === "base" ? (
      <Badge tone="good">{t("model.badge.base")}</Badge>
    ) : meta?.source === "bundled" ? (
      <Badge tone="warn">{t("model.badge.bundled")}</Badge>
    ) : meta?.source === "partial" ? (
      <Badge tone="neutral">{t("model.badge.manual")}</Badge>
    ) : null;

  const searchInput = (cls = "") => (
    <div className={"relative " + cls}>
      <input
        dir="ltr"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // The box usually holds the loaded model's name: typing starts a new search.
        onFocus={(e) => e.target.select()}
        placeholder={t("model.search.placeholder")}
        // Nothing has been picked yet, so the field that needs filling carries a
        // standing highlight instead of the neutral control ring. It drops back
        // to normal the moment a model is resolved.
        className={
          "w-full rounded-xl bg-ink-850 px-3 py-2.5 text-sm text-white ring-1 outline-none placeholder:text-slate-500 focus:ring-brand-500/60 " +
          (arch ? "ring-control" : "ring-brand-500/50")
        }
      />
      {searching && (
        <span className="absolute end-3 top-3 text-xs text-slate-500">{t("model.search.searching")}</span>
      )}
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-white/10 bg-ink-850 shadow-2xl">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => pick(r.id)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-brand-600/20"
              >
                <span className="truncate text-slate-200">{r.id}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {r.gated && <Badge tone="warn">gated</Badge>}
                  {typeof r.downloads === "number" && (
                    <span className="text-[11px] text-slate-500">↓ {formatParams(r.downloads)}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const searchHints = (
    <>
      {offline && <p className="mt-2 text-xs text-warn/90">{t("model.search.offline")}</p>}
      {loadingId && <p className="mt-2 text-xs text-slate-400">{t("model.search.loading", { id: loadingId })}</p>}
      {error && <p className="mt-2 text-xs text-bad">{error}</p>}
    </>
  );

  return (
    <div>
      {!compact && <SectionTitle step="1" title={t("model.step")} />}
      <div className={compact && tab === "search" ? "flex flex-wrap items-center gap-2" : undefined}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "search", label: t("model.tab.search") },
            { value: "presets", label: t("model.tab.presets") },
            ...(hideCustom ? [] : [{ value: "custom" as Tab, label: t("model.tab.custom") }]),
          ]}
        />
        {compact && tab === "search" && searchInput("min-w-[14rem] flex-1")}
      </div>

      {!compact && tab === "search" && <div className="mt-3">{searchInput()}</div>}
      {tab === "search" && searchHints}

      {tab === "presets" && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {KNOWN_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => pick(m.hfId)}
              className={
                "rounded-xl px-3 py-2 text-start text-xs ring-1 transition " +
                (hfId === m.hfId
                  ? "bg-brand-600/30 ring-brand-500/50"
                  : "bg-ink-850 ring-white/10 hover:bg-white/5")
              }
            >
              <div className="font-medium text-slate-100">{m.displayName}</div>
              <div className="text-[11px] text-slate-500">
                {formatParams(m.numParams)}
                {m.isMoE ? " · MoE" : ""}
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === "custom" && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("field.params")}>
            <NumberInput
              value={arch?.numParams ? arch.numParams / 1e9 : 7}
              onChange={(v) => setCustom({ numParams: v * 1e9 })}
              min={0}
              step={0.1}
              suffix="B"
            />
          </Field>
          <Field label={t("field.layers")}>
            <NumberInput value={arch?.numLayers ?? 32} onChange={(v) => setCustom({ numLayers: v })} min={1} />
          </Field>
          <Field label={t("field.hidden")}>
            <NumberInput value={arch?.hiddenSize ?? 4096} onChange={(v) => setCustom({ hiddenSize: v })} min={1} />
          </Field>
          <Field label={t("field.attnHeads")}>
            <NumberInput
              value={arch?.numAttentionHeads ?? 32}
              onChange={(v) => setCustom({ numAttentionHeads: v })}
              min={1}
            />
          </Field>
          <Field label={t("field.kvHeads")} hint={t("common.gqa")}>
            <NumberInput
              value={arch?.numKeyValueHeads ?? 8}
              onChange={(v) => setCustom({ numKeyValueHeads: v })}
              min={1}
            />
          </Field>
          <Field label={t("field.headDim")} hint={t("common.optional")}>
            <NumberInput
              value={arch?.headDim ?? 0}
              onChange={(v) => setCustom({ headDim: v || undefined })}
              min={0}
            />
          </Field>
        </div>
      )}

      {/* Resolved summary */}
      {arch && (
        <div className={"flex flex-wrap items-center gap-2 rounded-xl bg-ink-850/50 text-xs ring-1 ring-white/5 " + (compact ? "mt-2 p-2" : "mt-4 p-3")}>

          {sourceBadge}
          {meta?.gated && <Badge tone="warn">gated</Badge>}
          {meta?.isMoE && <Badge tone="neutral">MoE</Badge>}
          {meta?.weightDtype && <Badge tone="good">{meta.weightDtype.toUpperCase()}</Badge>}
          {meta?.kvDtype && <Badge tone="good">KV {meta.kvDtype.toUpperCase()}</Badge>}
          {meta?.modelType && <Badge>{meta.modelType}</Badge>}
          <span className="text-slate-300">{t("model.params", { n: formatParams(arch.numParams) })}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            {arch.numLayers}L · {arch.hiddenSize}d · {arch.numAttentionHeads}/{arch.numKeyValueHeads}{" "}
            {t("model.heads")}
          </span>
          {/* MLA replaces the K/V pair with one shared latent, so the head counts
              printed above no longer drive the cache. Say so rather than quietly
              returning a number 25x smaller than the same config would imply. */}
          {arch.unmodelled?.length ? <Badge tone="warn">{t("model.badge.partial")}</Badge> : null}
          {arch.placeholder ? <Badge tone="warn">{t("model.badge.placeholder")}</Badge> : null}
          {usesMla(arch) ? (
            <Badge tone="good">{t(usesDsa(arch) ? "common.dsa" : "common.mla")}</Badge>
          ) : usesCompressedAttn(arch) ? (
            <Badge tone="good">{t(arch.compressedAttn?.shared ? "common.csa41" : "common.csa")}</Badge>
          ) : (
            arch.numKeyValueHeads < arch.numAttentionHeads && <Badge tone="good">{t("common.gqa")}</Badge>
          )}
        </div>
      )}
      {hfId && meta?.security && <HfScanBar hfId={hfId} security={meta.security} compact={compact} />}
      {meta?.warningKey && (
        <p className="mt-2 text-xs text-warn">{t(`warning.${meta.warningKey}`)}</p>
      )}
      {/* A stand-in architecture: its figures are not the model's (audit B6). */}
      {arch?.placeholder ? <p className="mt-2 text-xs text-warn">{t("warning.placeholder")}</p> : null}
      {/* Layers the sizing does not follow yet: the figures stay, marked approximate. */}
      {arch?.unmodelled?.length ? (
        <p className="mt-2 text-xs text-warn">{t("warning.archPartial", { keys: joinList(lang, arch.unmodelled) })}</p>
      ) : null}
      {/* vLLM 0.31 will not load it: the figures stay, so nobody plans a deployment that will not start. */}
      {arch?.notInVllm ? (
        <p className="mt-2 text-xs text-warn">
          {arch.notInVllm.until
            ? t("warning.vllmRemoved", { arch: arch.notInVllm.arch, v: arch.notInVllm.until })
            : t("warning.vllmLinear", { arch: arch.notInVllm.arch })}
        </p>
      ) : null}
      {/* Its own code is its runtime, not vLLM: the figures stay, marked as vLLM's. */}
      {arch?.ownRuntime ? <p className="mt-2 text-xs text-warn">{t("warning.ownRuntime", { cls: arch.ownRuntime })}</p> : null}
    </div>
  );
}
