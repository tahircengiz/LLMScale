import { useEffect, useMemo, useRef, useState } from "react";
import { calculate, type Dtype } from "../lib/calc";
import { batchFor, GPUS } from "../lib/gpus";
import { formatParams } from "../lib/format";
import { useLang } from "../lib/i18n";
import { DEFAULT_STATE, type AppState } from "../lib/urlState";
import { Controls } from "../components/Controls";
import { Results } from "../components/Results";
import { GpuFit } from "../components/GpuFit";
import { WeightsFit } from "../components/WeightsFit";
import { Card } from "../components/ui";
import { EXPLORE_DATA } from "./models.data";
import { EMPTY_DRAFT, ExploreModelPicker, type PickerTab, type UploadDraft } from "./ExploreModelPicker";
import { resolveUpload } from "./upload";
import { AdvisorPanel } from "./AdvisorPanel";
import type { CurrentSetup } from "./advisor";
import { keepOnReload } from "./claude";

const MODELS = EXPLORE_DATA.models;
const SITE = "https://tahircengiz.github.io/LLMScale/";
const SOURCE = "https://github.com/tahircengiz/LLMScale";
/** The page opens mid-use, on a model and a card most visitors know. */
const START_MODEL = "Qwen/Qwen3-8B";
const START_GPU = "rtx4090-24";
const STORE_KEY = "llmscale-explore:v1";
const DTYPES: readonly Dtype[] = ["fp32", "fp16", "bf16", "fp8", "int8", "int4"];

type Settings = Omit<AppState, "hfId" | "arch">;

/** What survives a reload: in claude.hot across a new version, and the list pick
 *  and settings in this browser's storage across visits. A dropped index is left
 *  out (it can run to megabytes); config.json and the fields are kept. */
export interface Saved {
  tab?: PickerTab;
  hfId?: string;
  settings?: Partial<Settings>;
  draft?: Partial<UploadDraft>;
}

function readStore(): Saved | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function writeStore(s: Saved): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* storage refused (private mode, sandbox): the page works without it */
  }
}

/** Settings from storage, each kept only if it still makes sense. */
function cleanSettings(s: Partial<Settings> | undefined): Partial<Settings> {
  if (!s || typeof s !== "object") return {};
  const out: Partial<Settings> = {};
  const num = (v: unknown, min: number) => typeof v === "number" && Number.isFinite(v) && v >= min;
  if (DTYPES.includes(s.weightDtype as Dtype)) out.weightDtype = s.weightDtype;
  if (DTYPES.includes(s.kvDtype as Dtype)) out.kvDtype = s.kvDtype;
  if (num(s.contextLength, 1)) out.contextLength = s.contextLength;
  if (num(s.concurrency, 1)) out.concurrency = s.concurrency;
  if (num(s.gpuUtil, 0.05) && (s.gpuUtil as number) <= 1) out.gpuUtil = s.gpuUtil;
  if (num(s.loadPrompt, 0)) out.loadPrompt = s.loadPrompt;
  if (num(s.loadOutput, 0)) out.loadOutput = s.loadOutput;
  if (num(s.loadPrefix, 0)) out.loadPrefix = s.loadPrefix;
  if (typeof s.gpuId === "string" && (s.gpuId === "" || GPUS.some((g) => g.id === s.gpuId))) out.gpuId = s.gpuId;
  if (typeof s.migId === "string") out.migId = s.migId;
  if (num(s.gpuCount, 1)) out.gpuCount = s.gpuCount;
  return out;
}

function cleanDraft(d: Partial<UploadDraft> | undefined): UploadDraft {
  if (!d || typeof d !== "object") return EMPTY_DRAFT;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const files = Array.isArray(d.files) ? d.files.filter((f) => f && (f.kind === "config" || f.kind === "hfQuant") && typeof f.name === "string") : [];
  return { ...EMPTY_DRAFT, config: str(d.config), hfQuant: str(d.hfQuant), name: str(d.name), paramsB: str(d.paramsB), files };
}

const REPO_ID = /^[\w.-]+\/[\w.-]+$/;

export function ExploreApp({ saved }: { saved: Saved | null }) {
  const { t } = useLang();
  const start = saved ?? readStore();
  const [tab, setTab] = useState<PickerTab>(start?.tab === "upload" ? "upload" : "list");
  const [hfId, setHfId] = useState(() => (MODELS.some((m) => m.hfId === start?.hfId) ? start!.hfId! : START_MODEL));
  const [settings, setSettings] = useState<Settings>(() => {
    const m = MODELS.find((x) => x.hfId === hfId);
    const { hfId: _h, arch: _a, ...base } = DEFAULT_STATE;
    return { ...base, weightDtype: m?.weightDtype ?? "bf16", kvDtype: m?.kvDtype ?? "fp16", gpuId: START_GPU, ...cleanSettings(start?.settings) };
  });
  const [draft, setDraft] = useState<UploadDraft>(() => cleanDraft(saved?.draft));

  const listModel = MODELS.find((m) => m.hfId === hfId) ?? MODELS[0];
  const upload = useMemo(() => {
    if (!draft.config.trim()) return null;
    const b = Number(draft.paramsB);
    return resolveUpload({
      config: draft.config,
      index: draft.index || undefined,
      hfQuant: draft.hfQuant || undefined,
      name: draft.name,
      params: draft.paramsB.trim() && b > 0 ? b * 1e9 : undefined,
    });
  }, [draft]);
  const fromUpload = tab === "upload" && upload?.ok === true;
  const arch = upload?.ok && fromUpload ? upload.arch : listModel.arch;
  const label = fromUpload ? draft.name.trim() || "Uploaded model" : listModel.name;
  const linkId = fromUpload ? (REPO_ID.test(draft.name.trim()) ? draft.name.trim() : "") : listModel.hfId;

  // The precisions follow the model being sized, as the site preselects them on a
  // pick: a listed model's detected ones, or what the uploaded files say.
  const detected = fromUpload && upload?.ok ? `u|${upload.weightDtype ?? ""}|${upload.kvDtype ?? ""}` : `l|${listModel.hfId}`;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fromUpload && upload?.ok) {
      setSettings((s) => ({ ...s, weightDtype: upload.weightDtype ?? "bf16", kvDtype: upload.kvDtype ?? "fp16" }));
    } else {
      setSettings((s) => ({ ...s, weightDtype: listModel.weightDtype ?? "bf16", kvDtype: listModel.kvDtype ?? "fp16" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detected]);

  const latest = useRef<Saved>({});
  latest.current = {
    tab,
    hfId,
    settings,
    draft: { config: draft.config, hfQuant: draft.hfQuant, name: draft.name, paramsB: draft.paramsB, files: draft.files.filter((f) => f.kind !== "index") },
  };
  useEffect(() => keepOnReload(() => latest.current), []);
  useEffect(() => writeStore({ hfId, settings }), [hfId, settings]);

  const patch = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }));
  const gpu = GPUS.find((g) => g.id === settings.gpuId);
  const result = useMemo(
    () =>
      calculate({
        arch,
        weightDtype: settings.weightDtype,
        kvDtype: settings.kvDtype,
        contextLength: settings.contextLength,
        concurrency: settings.concurrency,
        batch: gpu ? batchFor(gpu, settings.migId) : undefined,
      }),
    [arch, settings, gpu],
  );
  const cardName = gpu ? (settings.migId ? `${gpu.name} MIG ${settings.migId}` : gpu.name) : undefined;

  const current: CurrentSetup = {
    label,
    arch,
    weightDtype: settings.weightDtype,
    kvDtype: settings.kvDtype,
    contextLength: settings.contextLength,
    concurrency: settings.concurrency,
    gpuId: settings.gpuId,
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-6">
      <header className="mb-6 flex items-start gap-3">
        <Logo />
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl">How much VRAM does your LLM need?</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Pick one of {MODELS.length} popular models or upload any model's config.json, set precision, context and users, and see
            the memory it takes and which of {GPUS.length} GPUs and devices it fits.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <ExploreModelPicker
              models={MODELS}
              tab={tab}
              onTab={setTab}
              selectedId={fromUpload ? "" : hfId}
              onPick={(m) => setHfId(m.hfId)}
              draft={draft}
              onDraft={setDraft}
              upload={upload}
            />
          </Card>
          <Card className="p-5">
            <Controls
              weightDtype={settings.weightDtype}
              kvDtype={settings.kvDtype}
              contextLength={settings.contextLength}
              concurrency={settings.concurrency}
              gpuUtil={settings.gpuUtil}
              load={{ prompt: settings.loadPrompt, output: settings.loadOutput, prefix: settings.loadPrefix }}
              hfId=""
              maxContext={arch.maxContext}
              ownRuntime={!!arch.ownRuntime}
              onChange={patch}
            />
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <p className="mb-3 flex flex-wrap items-baseline gap-x-2 text-xs text-slate-400">
              <span>Sizing</span>
              <span className="text-sm font-semibold text-white">{label}</span>
              <span>
                {formatParams(arch.numParams)} parameters{arch.numExperts ? " · MoE" : ""}
              </span>
              {tab === "upload" && !fromUpload && <span className="text-warn">from the list until your upload is complete</span>}
            </p>
            <Results result={result} cardName={cardName} moe={!!arch.numExperts} ownRuntime={!!arch.ownRuntime} />
          </Card>
          <Card className="p-5">
            {arch.ownRuntime ? (
              <WeightsFit weightsGiB={result.weightsGiB} gpuId={settings.gpuId} onGpu={(id) => patch({ gpuId: id, migId: "" })} />
            ) : (
              <GpuFit
                hfId={linkId}
                arch={arch}
                weightDtype={settings.weightDtype}
                kvDtype={settings.kvDtype}
                contextLength={settings.contextLength}
                concurrency={settings.concurrency}
                gpuUtil={settings.gpuUtil}
                load={settings.loadPrompt > 0 ? { promptTokens: settings.loadPrompt, outputTokens: settings.loadOutput, sharedPrefix: settings.loadPrefix } : null}
                totalGiB={result.totalGiB}
                gpuId={settings.gpuId}
                migId={settings.migId}
                onGpu={(id) => patch({ gpuId: id, migId: "" })}
                onMig={(id) => patch({ migId: id, gpuCount: 1 })}
                gpuCount={settings.gpuCount}
                onGpuCount={(n) => patch({ gpuCount: n, migId: "" })}
                onWeightDtype={(d) => patch({ weightDtype: d })}
              />
            )}
          </Card>
        </div>
      </div>

      <div className="mt-5">
        <AdvisorPanel models={MODELS} current={current} />
      </div>

      <details className="group mt-5 rounded-2xl border border-white/10 bg-ink-900/50 p-5 text-sm text-slate-300">
        <summary className="cursor-pointer list-none font-semibold text-white">{t("method.summary")}</summary>
        <div className="mt-3 space-y-3 text-slate-400">
          {(["weights", "kv", "overhead"] as const).map((k) => (
            <p key={k}>
              <strong className="text-slate-200">{t(`method.${k}Term`)}</strong> {t(`method.${k}Text`)}
            </p>
          ))}
          <p className="text-xs text-slate-500">{t("method.disclaimer")}</p>
        </div>
      </details>

      <footer className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <span>
          LLMScale by Tahir Ali Cengiz · model list from Hugging Face, {EXPLORE_DATA.generated}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <a href={SITE} className="font-medium text-brand-400 hover:underline">
            Full site with more tools
          </a>
          <a href={SOURCE} className="font-medium text-brand-400 hover:underline">
            Source code (AGPL-3.0)
          </a>
        </span>
      </footer>
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="mt-0.5 h-10 w-10 shrink-0" aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="14" className="fill-ink-800" />
      <rect x="16" y="16" width="32" height="32" rx="6" fill="none" stroke="currentColor" strokeWidth="3.5" className="text-brand-500" />
      <rect x="25" y="25" width="14" height="14" rx="2.5" fill="currentColor" className="text-brand-500" />
      <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" className="text-brand-500">
        <path d="M24 8v8M32 8v8M40 8v8M24 48v8M32 48v8M40 48v8" />
        <path d="M8 24h8M8 32h8M8 40h8M48 24h8M48 32h8M48 40h8" />
      </g>
    </svg>
  );
}
