import { useMemo, useRef, useState, type DragEvent } from "react";
import { DTYPE_LABELS } from "../lib/calc";
import { formatParams } from "../lib/format";
import { parseConfigJson } from "../lib/hf";
import { searchModels, type ExploreModel } from "./data";
import type { ParamSource, UploadResult } from "./upload";

export type PickerTab = "list" | "upload";

/** The files and fields of the upload tab, kept by the page (ExploreApp). */
export interface UploadDraft {
  config: string;
  index: string;
  hfQuant: string;
  /** File names as dropped, for the chips. */
  files: { kind: FileKind; name: string }[];
  name: string;
  /** Billions, as typed. */
  paramsB: string;
}

export const EMPTY_DRAFT: UploadDraft = { config: "", index: "", hfQuant: "", files: [], name: "", paramsB: "" };

type FileKind = "config" | "index" | "hfQuant";

const SOURCE_TEXT: Record<ParamSource, string> = {
  manual: "typed by you",
  index: "from the safetensors index",
  config: "counted from config.json",
  name: "guessed from the name; check it",
};

const ERROR_TEXT: Record<string, string> = {
  "config-json": "config.json is not valid JSON.",
  "config-arch": "This config has no layer count, hidden size or head count. Is it a model's config.json?",
  "index-json": "The safetensors index is not valid JSON.",
  "quant-json": "hf_quant_config.json is not valid JSON.",
  params:
    "This config does not say how many parameters the model has. Add model.safetensors.index.json, type the model's repo id, or enter the count in billions.",
};

/** Which file a dropped JSON is, by what it holds rather than its name. */
function kindOf(text: string): FileKind | null {
  try {
    const j = parseConfigJson(text);
    if (!j || typeof j !== "object") return null;
    if (j.weight_map || typeof j.metadata?.total_size === "number") return "index";
    if (j.producer || (j.quantization && !j.num_hidden_layers && !j.text_config)) return "hfQuant";
    return "config";
  } catch {
    return null;
  }
}

const ICON = "h-4 w-4 shrink-0";
function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={ICON} aria-hidden="true">
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
    </svg>
  );
}
function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7" aria-hidden="true">
      <path d="M12 15V4m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
    </svg>
  );
}
function FileIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M5 2.5h6l4 4V17a.5.5 0 0 1-.5.5h-9A.5.5 0 0 1 5 17z" strokeLinejoin="round" />
      <path d="M11 2.5V7h4" strokeLinejoin="round" />
    </svg>
  );
}

export function ExploreModelPicker({
  models,
  tab,
  onTab,
  selectedId,
  onPick,
  draft,
  onDraft,
  upload,
}: {
  models: readonly ExploreModel[];
  tab: PickerTab;
  onTab: (t: PickerTab) => void;
  /** The listed model being sized, when the list is the source. */
  selectedId: string;
  onPick: (m: ExploreModel) => void;
  draft: UploadDraft;
  onDraft: (d: UploadDraft) => void;
  upload: UploadResult | null;
}) {
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600/30 text-xs font-bold text-brand-400 ring-1 ring-brand-500/40">
            1
          </span>
          <h2 className="text-base font-semibold tracking-tight text-white">Model</h2>
        </div>
        <div role="tablist" aria-label="Model source" className="flex gap-1 rounded-xl bg-ink-850 p-1 ring-1 ring-white/10">
          {(
            [
              ["list", `Popular models (${models.length})`],
              ["upload", "Upload config"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={
                "min-h-[36px] rounded-lg px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 " +
                (tab === id ? "bg-brand-600 text-onbrand shadow" : "text-slate-300 hover:bg-white/5")
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "list" ? (
        <ModelList models={models} selectedId={selectedId} onPick={onPick} />
      ) : (
        <UploadPanel draft={draft} onDraft={onDraft} result={upload} />
      )}
    </div>
  );
}

function ModelList({ models, selectedId, onPick }: { models: readonly ExploreModel[]; selectedId: string; onPick: (m: ExploreModel) => void }) {
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("");
  const families = useMemo(() => [...new Set(models.map((m) => m.family))], [models]);
  const shown = useMemo(() => {
    const inFamily = family ? models.filter((m) => m.family === family) : models;
    return searchModels(inFamily, query, inFamily.length);
  }, [models, family, query]);

  return (
    <div>
      <label className="flex items-center gap-2 rounded-xl bg-ink-850 px-3 text-slate-400 ring-1 ring-control focus-within:ring-2 focus-within:ring-brand-500/70">
        <SearchIcon />
        <span className="sr-only">Search models</span>
        <input
          id="model-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: qwen3 32b, llama 70b, moe…"
          className="min-h-[44px] w-full bg-transparent text-base text-white outline-none placeholder:text-slate-500 sm:text-sm"
        />
      </label>
      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Families">
        {["", ...families].map((f) => (
          <button
            key={f || "all"}
            type="button"
            aria-pressed={family === f}
            onClick={() => setFamily(f)}
            className={
              "min-h-[32px] shrink-0 rounded-full px-3 text-xs font-medium ring-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 " +
              (family === f ? "bg-brand-600 text-onbrand ring-brand-500" : "text-slate-300 ring-white/10 hover:bg-white/5")
            }
          >
            {f || "All"}
          </button>
        ))}
      </div>
      <ul className="mt-3 max-h-[340px] space-y-1 overflow-y-auto pe-1" aria-label="Models">
        {shown.length === 0 && (
          <li className="rounded-xl px-3 py-6 text-center text-sm text-slate-400">
            No listed model matches. Upload its config.json instead.
          </li>
        )}
        {shown.map((m) => {
          const on = m.hfId === selectedId;
          return (
            <li key={m.hfId}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(m)}
                className={
                  "flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 " +
                  (on ? "bg-brand-600/20 ring-1 ring-brand-500/60" : "hover:bg-white/5")
                }
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-white">{m.name}</span>
                  <span className="block truncate font-mono text-[11.5px] text-slate-400">{m.hfId}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-slate-300">
                  {m.isMoE && <span className="rounded-md bg-white/5 px-1.5 py-0.5 ring-1 ring-white/10">MoE</span>}
                  {m.weightDtype && m.weightDtype !== "bf16" && (
                    <span className="rounded-md bg-white/5 px-1.5 py-0.5 ring-1 ring-white/10">{DTYPE_LABELS[m.weightDtype]}</span>
                  )}
                  <span className="w-14 text-end tabular-nums">{formatParams(m.arch.numParams)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function UploadPanel({ draft, onDraft, result }: { draft: UploadDraft; onDraft: (d: UploadDraft) => void; result: UploadResult | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState("");

  async function take(list: FileList | null) {
    if (!list || list.length === 0) return;
    let next = { ...draft };
    const skipped: string[] = [];
    for (const f of Array.from(list)) {
      if (f.size > 64 * 1024 * 1024) {
        skipped.push(`${f.name} (too large)`);
        continue;
      }
      const text = await f.text();
      const kind = kindOf(text);
      if (!kind) {
        skipped.push(`${f.name} (not JSON)`);
        continue;
      }
      next = { ...next, [kind]: text, files: [...next.files.filter((x) => x.kind !== kind), { kind, name: f.name }] };
    }
    setNotice(skipped.length ? `Skipped: ${skipped.join(", ")}` : "");
    onDraft(next);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files);
  }

  function remove(kind: FileKind) {
    onDraft({ ...draft, [kind]: "", files: draft.files.filter((x) => x.kind !== kind) });
  }

  const pasted = draft.config && !draft.files.some((f) => f.kind === "config");

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={
          "flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition " +
          (over ? "border-brand-500 bg-brand-600/10" : "border-white/15")
        }
      >
        <span className="text-brand-400">
          <UploadIcon />
        </span>
        <p className="text-sm font-medium text-white">Drop a model's config.json here</p>
        <p className="max-w-sm text-[11.5px] leading-relaxed text-slate-400">
          Add model.safetensors.index.json for an exact parameter count, and hf_quant_config.json for a ModelOpt checkpoint.
          Files stay in your browser.
        </p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="mt-1 min-h-[40px] rounded-xl bg-brand-600 px-4 text-sm font-semibold text-onbrand shadow transition hover:bg-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          Choose files
        </button>
        <input
          ref={input}
          id="upload-files"
          type="file"
          accept=".json,application/json"
          multiple
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {(draft.files.length > 0 || pasted) && (
        <ul className="flex flex-wrap gap-2" aria-label="Files in use">
          {draft.files.map((f) => (
            <li key={f.kind} className="flex items-center gap-1.5 rounded-full bg-ink-850 py-1 ps-2.5 pe-1 text-xs text-slate-200 ring-1 ring-white/10">
              <FileIcon />
              <span className="max-w-[180px] truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => remove(f.kind)}
                aria-label={`Remove ${f.name}`}
                className="grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="m2 2 8 8M10 2l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
          {pasted && <li className="rounded-full bg-ink-850 px-2.5 py-1 text-xs text-slate-200 ring-1 ring-white/10">config.json (pasted)</li>}
        </ul>
      )}
      {notice && <p className="text-xs text-warn">{notice}</p>}

      <details className="group rounded-xl bg-ink-850/60 ring-1 ring-white/10">
        <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-medium text-slate-200 marker:hidden">
          Paste config.json instead
        </summary>
        <div className="px-3 pb-3">
          <label htmlFor="upload-paste" className="sr-only">
            config.json text
          </label>
          <textarea
            id="upload-paste"
            value={draft.files.some((f) => f.kind === "config") ? "" : draft.config}
            onChange={(e) => onDraft({ ...draft, config: e.target.value, files: draft.files.filter((f) => f.kind !== "config") })}
            rows={6}
            spellCheck={false}
            placeholder='{ "architectures": ["Qwen3ForCausalLM"], "num_hidden_layers": 36, … }'
            className="w-full rounded-lg bg-ink-900 p-2 font-mono text-[12px] text-slate-200 outline-none ring-1 ring-control focus:ring-2 focus:ring-brand-500/70"
          />
        </div>
      </details>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-400">Repo id or name (optional)</span>
          <input
            id="upload-name"
            type="text"
            value={draft.name}
            onChange={(e) => onDraft({ ...draft, name: e.target.value })}
            placeholder="org/Model-32B-Instruct-AWQ"
            className="min-h-[44px] w-full rounded-xl bg-ink-850 px-3 text-base text-white outline-none ring-1 ring-control placeholder:text-slate-500 focus:ring-2 focus:ring-brand-500/70 sm:text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-400">Parameters (B)</span>
          <input
            id="upload-params"
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={draft.paramsB}
            onChange={(e) => onDraft({ ...draft, paramsB: e.target.value })}
            placeholder="auto"
            className={
              "min-h-[44px] w-full rounded-xl bg-ink-850 px-3 text-base text-white outline-none ring-1 placeholder:text-slate-500 focus:ring-2 focus:ring-brand-500/70 sm:text-sm " +
              (result && !result.ok && result.error === "params" ? "ring-warn" : "ring-control")
            }
          />
        </label>
      </div>

      <div aria-live="polite">
        {result?.ok && (
          <p className="text-sm text-slate-300">
            <span className="font-semibold text-white">{formatParams(result.arch.numParams)}</span> parameters,{" "}
            {SOURCE_TEXT[result.paramSource]}
            {result.weightDtype ? ` · weights ${DTYPE_LABELS[result.weightDtype]}` : ""}
            {result.isMoE ? " · MoE" : ""}
          </p>
        )}
        {result && !result.ok && <p className="text-sm text-warn">{ERROR_TEXT[result.error]}</p>}
        {!result && !draft.config && <p className="text-xs text-slate-400">Find config.json in the model's Files tab on Hugging Face.</p>}
      </div>
    </div>
  );
}
