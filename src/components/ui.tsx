import { useId, useState, type ReactNode } from "react";
import { settledValue, typedValue } from "../lib/numberField";
import { InfoTip, Tip } from "./tip";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        "card rounded-2xl border border-white/10 bg-ink-900/70 backdrop-blur-sm shadow-xl shadow-black/30 " +
        className
      }
    >
      {children}
    </div>
  );
}

export function SectionTitle({
  step,
  title,
  hint,
}: {
  step?: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mb-4 flex items-baseline gap-2">
      {step && (
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600/30 text-xs font-bold text-brand-400 ring-1 ring-brand-500/40">
          {step}
        </span>
      )}
      <h2 className="text-base font-semibold tracking-tight text-white">{title}</h2>
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
  info,
  group = false,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  /** What the setting is, on hover of the ⓘ beside its label. */
  info?: string;
  /** The control is a set of buttons (Segmented). A <label> around those passes a
   *  click on any of its text to the first button, which changed the setting. */
  group?: boolean;
}) {
  const id = useId();
  const Wrap = group ? "div" : "label";
  return (
    <Wrap className="block" {...(group ? { role: "group", "aria-labelledby": id } : {})}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5">
          <span id={id} className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</span>
          {info && <InfoTip text={info} />}
        </span>
        {hint && <span className="text-xs text-slate-500">{hint}</span>}
      </div>
      {children}
    </Wrap>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  nowrap = false,
}: {
  value: T;
  /** `hint`: what the option means, on hover or focus. */
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  /** Keep the options side by side at their natural width, for a row of
   *  header switches where a group that wraps inside itself breaks the row.
   *  Below 360px the options trim their side padding to 0.375rem, which is what
   *  lets the header's controls share one line on a 320px phone. */
  nowrap?: boolean;
}) {
  return (
    <div className={"flex gap-1 rounded-xl bg-ink-850 p-1 ring-1 ring-white/10 " + (nowrap ? "shrink-0" : "flex-wrap")}>
      {options.map((o) => (
        <Tip key={o.value} text={o.hint}>
        <button
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={
            (size === "sm" ? "px-2.5 py-1 text-xs " : "px-3 py-1.5 text-sm ") +
            (nowrap ? "whitespace-nowrap max-[360px]:px-1.5 " : "") +
            "rounded-lg font-medium transition " +
            (value === o.value
              ? "bg-brand-600 text-onbrand shadow"
              : "text-slate-300 hover:bg-white/5")
          }
        >
          {o.label}
        </button>
        </Tip>
      ))}
    </div>
  );
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  id,
}: {
  id?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  // The text as typed, until the field is left or Enter is pressed: the limits
  // apply then, not to a number that is half typed.
  const [draft, setDraft] = useState<string | null>(null);
  const settle = () => {
    if (draft === null) return;
    setDraft(null);
    const v = settledValue(draft, min, max);
    if (v !== null && v !== typedValue(draft, min, max)) onChange(v);
  };
  return (
    <div className="flex items-center rounded-xl bg-ink-850 ring-1 ring-control focus-within:ring-brand-500/60">
      <input
        id={id}
        type="number"
        value={draft ?? (Number.isFinite(value) ? value : "")}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = typedValue(e.target.value, min, max);
          if (v !== null) onChange(v);
        }}
        onBlur={settle}
        onKeyDown={(e) => e.key === "Enter" && settle()}
        className="w-full bg-transparent px-3 py-2 text-sm text-white outline-none"
      />
      {suffix && <span className="pe-3 text-xs text-slate-500">{suffix}</span>}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl bg-ink-850/60 p-3 ring-1 ring-white/5">
      <div className="text-[11px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className={"mt-0.5 text-lg font-semibold " + (accent ? "text-accent-400" : "text-white")}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  const tones = {
    neutral: "bg-white/5 text-slate-300 ring-white/10",
    good: "bg-accent-500/15 text-accent-400 ring-accent-500/30",
    warn: "bg-warn/15 text-warn ring-warn/30",
    bad: "bg-bad/15 text-bad ring-bad/30",
  } as const;
  return (
    <span className={"inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 " + tones[tone]}>
      {children}
    </span>
  );
}
