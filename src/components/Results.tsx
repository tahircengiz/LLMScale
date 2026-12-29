import type { CalcResult } from "../lib/calc";
import { formatBytes, formatGiB, formatInt } from "../lib/format";
import { useLang } from "../lib/i18n";
import { AMBER, COBALT, GREEN, GREY } from "../lib/palette";
import { SectionTitle, Stat } from "./ui";

const SEGMENTS = [
  { key: "weights", i18n: "seg.weights", color: COBALT },
  { key: "kv", i18n: "seg.kv", color: GREEN },
  { key: "act", i18n: "seg.act", color: AMBER },
  { key: "runtime", i18n: "seg.runtime", color: GREY },
] as const;

/** `cardName`: the device the overhead was sized for, when one is chosen. */
/** `moe`: the model routes to experts, the case the multi-GPU overhead note is about (E1). */
/** `ownRuntime`: the model runs on its own code (calc.ts, ModelArch.ownRuntime); only its
 *  weights are shown, as the cache and the overhead are vLLM's. */
/** `encoderOnly`: vLLM keeps no KV cache for the model, which a note under the zeros says. */
export function Results({
  result,
  cardName,
  moe = false,
  ownRuntime = false,
  encoderOnly = false,
}: {
  result: CalcResult;
  cardName?: string;
  moe?: boolean;
  ownRuntime?: boolean;
  encoderOnly?: boolean;
}) {
  const { t } = useLang();
  if (ownRuntime)
    return (
      <div>
        <div className="flex items-end justify-between">
          <SectionTitle title={t("results.title")} />
          <div className="text-end">
            <div className="text-3xl font-bold tracking-tight text-white">{formatGiB(result.weightsGiB)}</div>
            <div className="text-xs text-slate-500">{t("results.weightsOnly")}</div>
          </div>
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">{t("own.hidden")}</p>
      </div>
    );
  const parts = {
    weights: result.weightsGiB,
    kv: result.kvCacheGiB,
    act: result.activationsGiB,
    runtime: result.runtimeGiB,
  };
  const total = result.totalGiB || 1;

  return (
    <div>
      <div className="flex items-end justify-between">
        <SectionTitle title={t("results.title")} />
        <div className="text-end">
          <div className="text-3xl font-bold tracking-tight text-white">
            {formatGiB(result.totalGiB)}
          </div>
          <div className="text-xs text-slate-500">{t("results.totalRequired")}</div>
        </div>
      </div>

      {/* Stacked bar */}
      <div className="mt-2 flex h-5 w-full overflow-hidden rounded-full ring-1 ring-white/10">
        {SEGMENTS.map((s) => {
          const v = parts[s.key];
          const pct = (v / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={s.key}
              style={{ width: `${pct}%`, backgroundColor: s.color }}
              title={`${t(s.i18n)}${t("colon.sep")}${formatGiB(v)} (${pct.toFixed(0)}%)`}
            />
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {SEGMENTS.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
            {t(s.i18n)} — {formatGiB(parts[s.key])}
          </span>
        ))}
      </div>

      {/* The overhead is vLLM's, at the batch it profiles with on this card. */}
      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
        {t(cardName ? "results.overheadNote.card" : "results.overheadNote.none", {
          name: cardName ?? "",
          tokens: formatInt(result.batch.tokens),
          seqs: formatInt(result.batch.seqs),
        })}
        {result.marginGiB > 0 && <> {t("results.overheadNote.margin", { free: formatGiB(result.marginGiB) })}</>}
        {result.gpus > 1 && moe && <> {t("results.overheadNote.multi")}</>}
      </p>
      {result.hostGiB !== undefined && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{t("results.hostTables", { ram: formatGiB(result.hostGiB) })}</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t("stat.weights")} value={formatGiB(result.weightsGiB)} />
        <Stat label={t("stat.kvTotal")} value={formatGiB(result.kvCacheGiB)} accent />
        <Stat label={t("stat.kvSeq")} value={formatGiB(result.kvPerSeqGiB)} />
        <Stat
          label={t("stat.kvToken")}
          value={formatBytes(result.kvPerTokenBytes)}
          sub={result.compressed ? t("stat.kvCompressed") : t("stat.headDim", { n: result.headDim })}
        />
      </div>
      {encoderOnly && <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{t("results.encoderNote")}</p>}
      {result.compressed && (
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          {t(result.compressed.shared ? "results.compressedNote41" : "results.compressedNote", {
            grow: formatGiB(result.compressed.growGiB),
            fixed: formatGiB(result.compressed.fixedGiB),
            w: formatInt(result.compressed.window),
            tokens: formatInt(result.compressed.inFlight),
          })}
        </p>
      )}
    </div>
  );
}
