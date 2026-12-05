import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Lang } from "../lib/langs";
import { devCopy } from "./copy";
import { resolveSpotlight, type SpotlightAction } from "./intent";

interface SpotlightBarProps {
  lang: Lang;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (action: SpotlightAction) => void;
  autoFocus?: boolean;
  showHints?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function SpotlightBar({
  lang,
  query,
  onQueryChange,
  onSelect,
  autoFocus = false,
  showHints = true,
  inputRef,
}: SpotlightBarProps) {
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localRef;
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [focused, setFocused] = useState(false);

  const actions = useMemo(() => resolveSpotlight(query, lang), [query, lang]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (autoFocus) {
      const id = window.setTimeout(() => ref.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [autoFocus, ref]);

  const copy = devCopy(lang);
  const hints = copy.examples;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && actions.length > 0) {
      e.preventDefault();
      setSelectedIdx((i) => (i + 1) % actions.length);
    } else if (e.key === "ArrowUp" && actions.length > 0) {
      e.preventDefault();
      setSelectedIdx((i) => (i - 1 + actions.length) % actions.length);
    } else if (e.key === "Enter" && actions.length > 0) {
      e.preventDefault();
      onSelect(actions[selectedIdx] ?? actions[0]);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      onQueryChange("");
    }
  }

  return (
    <div className="relative w-full max-w-2xl">
      <div
        className={
          "lg-pane-strong lg-sheen rounded-[22px] p-1.5 transition-shadow duration-300 " +
          (focused ? "ring-2 ring-brand-500/45" : "")
        }
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
        }}
      >
        <div className="flex items-center gap-3 px-3.5 py-2.5">
          {/* Optical prism search icon */}
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600/12 text-brand-400">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
              <circle cx="11" cy="11" r="6.8" />
              <path d="m19.5 19.5-3.4-3.4" />
            </svg>
          </span>

          <input
            ref={ref}
            type="text"
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            spellCheck={false}
            aria-label={copy.spotlightAria}
            placeholder={copy.spotlightPlaceholder}
            className="w-full min-w-0 bg-transparent text-[15px] font-medium text-fg outline-none placeholder:font-normal placeholder:text-slate-400"
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
                ref.current?.focus();
              }}
              className="shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium text-slate-400 transition hover:bg-brand-500/12 hover:text-fg"
            >
              {copy.spotlightClear}
            </button>
          ) : (
            <kbd className="lg-chip hidden shrink-0 items-center rounded-lg px-2 py-0.5 font-mono text-[11px] font-semibold sm:inline-flex">
              ⌘K
            </kbd>
          )}
        </div>

        {/* Quiet intent suggestions when empty */}
        <AnimatePresence initial={false}>
          {showHints && !query && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-1.5 px-3.5 pb-2 pt-0.5 text-xs">
                <span className="text-slate-400">{copy.spotlightTry}</span>
                {hints.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      onQueryChange(h);
                      ref.current?.focus();
                    }}
                    className="lg-chip cursor-pointer rounded-full px-2.5 py-0.5 text-xs transition"
                  >
                    {h}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Live Spotlight Results Sheet */}
      <AnimatePresence>
        {query.trim().length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="lg-pane-strong mt-3 overflow-hidden rounded-[22px] p-2"
            role="listbox"
            aria-label={copy.spotlightResultsAria}
          >
            {actions.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-4 text-xs text-slate-400">
                <span>{copy.spotlightNoMatch(query.trim())}</span>
                <button
                  type="button"
                  onClick={() =>
                    onSelect({
                      id: "fallback-hf",
                      kind: "navigate",
                      title: "VRAM & GPU Fit",
                      subtitle: query.trim(),
                      group: copy.actionGroup,
                      chips: [query.trim()],
                      target: { kind: "tool", page: "sizing", query: `m=${encodeURIComponent(query.trim())}` },
                      score: 1,
                    })
                  }
                  className="cursor-pointer rounded-full bg-brand-600 px-3 py-1.5 text-xs font-medium text-onbrand shadow transition hover:bg-brand-500"
                >
                  {copy.spotlightOpenSizing}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {actions.map((act, idx) => {
                  const active = idx === selectedIdx;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onPointerEnter={() => setSelectedIdx(idx)}
                      onClick={() => onSelect(act)}
                      className="relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left outline-none"
                    >
                      {active && (
                        <motion.div
                          layoutId="spotlight-active-row"
                          transition={{ type: "spring", stiffness: 460, damping: 34 }}
                          className="lg-deck-pill absolute inset-0 rounded-2xl"
                        />
                      )}
                      <div className="relative z-10 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={"text-sm font-semibold " + (active ? "text-brand-400" : "text-fg")}>
                            {act.title}
                          </span>
                          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            {act.group}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-400">{act.subtitle}</p>
                      </div>
                      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        {act.chips.slice(0, 3).map((chip) => (
                          <span
                            key={chip}
                            className="rounded-full bg-brand-500/12 px-2 py-0.5 text-[11px] font-medium text-brand-400 ring-1 ring-inset ring-brand-500/25"
                          >
                            {chip}
                          </span>
                        ))}
                        <span className={"ml-1 font-mono text-xs " + (active ? "text-brand-400" : "text-slate-400")}>
                          ↵
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
