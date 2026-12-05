import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ENABLED_LANGS, LANG_META, type Lang } from "../lib/langs";
import { langHome } from "../lib/langPath";
import type { Theme } from "../lib/theme";
import {
  DEV_TREE,
  pickText,
  type DevTarget,
  type Level1Pillar,
  type Level2Branch,
} from "./catalog";
import { devCopy } from "./copy";
import type { SpotlightAction } from "./intent";
import { SpotlightBar } from "./SpotlightBar";

interface CascadeHubProps {
  lang: Lang;
  theme: Theme;
  onTheme: (next: Theme) => void;
  onLang: (next: Lang) => void;
  onNavigate: (target: DevTarget) => void;
  onCommand: (cmd: Extract<SpotlightAction, { kind: "command" }>["command"]) => void;
  spotlightInputRef: React.RefObject<HTMLInputElement | null>;
}

const SPRING = { type: "spring" as const, stiffness: 380, damping: 32, mass: 0.85 };

function PillarIcon({ id }: { id: Level1Pillar["id"] }) {
  if (id === "calculate") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M8 9h8M8 14h3M14 14h2" />
      </svg>
    );
  }
  if (id === "understand") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="12 3 21 8 12 13 3 8 12 3" />
        <polyline points="3 13 12 18 21 13" />
        <polyline points="3 18 12 22 21 18" />
      </svg>
    );
  }
  if (id === "serve") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m14.8 9.2-1.8 5.6-5.6 1.8 1.8-5.6 5.6-1.8Z" />
    </svg>
  );
}

/** Measures the horizontal center of an active button relative to a target tray,
 *  so the glowing Liquid Prism caret and caustic light beam glide smoothly to it
 *  with zero flowchart lines. */
function useAnchorOffset(
  activeKey: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  buttonMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>
) {
  const [offsetX, setOffsetX] = useState<number | null>(null);

  const measure = useCallback(() => {
    const tray = containerRef.current;
    const btn = buttonMap.current[activeKey];
    if (!tray || !btn) return;
    const trayRect = tray.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    if (br.width === 0 || trayRect.width === 0) return;
    const raw = br.left + br.width / 2 - trayRect.left;
    // Clamp gracefully inside the tray's rounded corners
    const clamped = Math.max(28, Math.min(trayRect.width - 28, raw));
    setOffsetX(clamped);
  }, [activeKey, containerRef, buttonMap]);

  useLayoutEffect(() => {
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [measure]);

  useEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && containerRef.current) ro.observe(containerRef.current);
    return () => {
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
    };
  }, [measure, containerRef]);

  return [offsetX, measure] as const;
}

function trackSheen(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}

export function CascadeHub({
  lang,
  theme,
  onTheme,
  onLang,
  onNavigate,
  onCommand,
  spotlightInputRef,
}: CascadeHubProps) {
  const [query, setQuery] = useState("");
  const [activeL1, setActiveL1] = useState<Level1Pillar["id"]>("calculate");
  const [activeL2, setActiveL2] = useState<string>("sizing");

  const hoverTimer1 = useRef<number | undefined>(undefined);
  const hoverTimer2 = useRef<number | undefined>(undefined);

  const l1Btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const l2Btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const tier2TrayRef = useRef<HTMLDivElement>(null);
  const tier3TrayRef = useRef<HTMLDivElement>(null);

  const pillar = DEV_TREE.find((p) => p.id === activeL1) ?? DEV_TREE[0];
  const branch: Level2Branch = pillar.branches.find((b) => b.id === activeL2) ?? pillar.branches[0];

  const [notch1X] = useAnchorOffset(pillar.id, tier2TrayRef, l1Btns);
  const [notch2X, remeasureNotch2] = useAnchorOffset(branch.id, tier3TrayRef, l2Btns);

  useEffect(() => {
    return () => {
      window.clearTimeout(hoverTimer1.current);
      window.clearTimeout(hoverTimer2.current);
    };
  }, []);

  function selectPillar(p: Level1Pillar) {
    setActiveL1(p.id);
    setActiveL2(p.branches[0].id);
  }

  function handleSpotlightSelect(action: SpotlightAction) {
    if (action.kind === "navigate") {
      onNavigate(action.target);
    } else {
      onCommand(action.command);
      setQuery("");
    }
  }

  const searching = query.trim().length > 0;
  const copy = devCopy(lang);
  const nextLang = ENABLED_LANGS[(ENABLED_LANGS.indexOf(lang) + 1) % 2] ?? ENABLED_LANGS[0];
  const base = import.meta.env.BASE_URL;

  return (
    <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center px-4 pb-20 pt-10 sm:px-6">
      {/* Quiet floating brand mark — NOT a top bar */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="mb-7 flex items-center gap-2.5 select-none"
      >
        <img src={`${base}favicon.svg`} alt="" className="h-6 w-6 drop-shadow-sm" />
        <span className="text-base font-bold tracking-tight text-fg">LLMScale</span>
        <span className="rounded-full bg-brand-600/12 px-2.5 py-0.5 text-[11px] font-medium text-brand-400 ring-1 ring-inset ring-brand-500/25">
          {theme === "glass" ? "Liquid Glass" : theme === "dark" ? "Dark Glass" : "Light Glass"}
        </span>
      </motion.div>

      {/* macOS Spotlight Intent Bar */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-30 flex w-full justify-center"
      >
        <SpotlightBar
          lang={lang}
          query={query}
          onQueryChange={setQuery}
          onSelect={handleSpotlightSelect}
          inputRef={spotlightInputRef}
        />
      </motion.div>

      {/* ══════════════════════════════════════════════════════════════════
          3-TIER DOWNWARD OPTICAL LIQUID GLASS CASCADE (Zero Flowchart Lines)
         ══════════════════════════════════════════════════════════════════ */}
      <motion.div
        animate={{
          opacity: searching ? 0.14 : 1,
          scale: searching ? 0.97 : 1,
          filter: searching ? "blur(4px)" : "blur(0px)",
        }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className={
          "relative z-10 mt-9 w-full max-w-4xl " + (searching ? "pointer-events-none select-none" : "")
        }
      >
        {/* ── LEVEL 1: Ana Maddeler (4 Sculptural Glass Lenses) ─────────── */}
        <div
          role="tablist"
          aria-label={copy.categoriesAria}
          className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5"
        >
          {DEV_TREE.map((p) => {
            const isOn = p.id === pillar.id;
            return (
              <button
                key={p.id}
                ref={(el) => {
                  l1Btns.current[p.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isOn}
                data-active={isOn ? "true" : "false"}
                onPointerMove={trackSheen}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse") return;
                  window.clearTimeout(hoverTimer1.current);
                  hoverTimer1.current = window.setTimeout(() => {
                    if (activeL1 !== p.id) selectPillar(p);
                  }, 70);
                }}
                onPointerLeave={() => window.clearTimeout(hoverTimer1.current)}
                onFocus={() => {
                  if (activeL1 !== p.id) selectPillar(p);
                }}
                onClick={() => selectPillar(p)}
                className={
                  "lg-pane lg-sheen relative cursor-pointer rounded-[22px] px-4 py-3.5 text-left outline-none transition-all duration-300 focus-visible:ring-2 focus-visible:ring-brand-500 " +
                  (isOn ? "lg-pillar-active -translate-y-0.5" : "opacity-80 hover:opacity-100")
                }
              >
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span
                    className={
                      "flex h-8 w-8 items-center justify-center rounded-xl transition-colors " +
                      (isOn
                        ? "bg-brand-600 text-onbrand shadow-md shadow-brand-600/30"
                        : "bg-brand-500/10 text-brand-400")
                    }
                  >
                    <PillarIcon id={p.id} />
                  </span>
                  <span
                    className={
                      "h-2 w-2 rounded-full transition-all duration-300 " +
                      (isOn ? "scale-100 bg-accent-400 shadow-[0_0_10px_var(--color-accent-400)]" : "scale-75 bg-slate-400/40")
                    }
                  />
                </div>
                <div className="relative z-10 mt-3">
                  <div className={"text-sm font-semibold tracking-tight " + (isOn ? "text-fg" : "text-slate-200")}>
                    {pickText(p.title, lang)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">{pickText(p.sub, lang)}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* ── LEVEL 2: Refractive Glass Deck + Gliding Optical Prism ────── */}
        <div className="relative mt-5 flex justify-center">
          <div ref={tier2TrayRef} className="lg-pane relative w-full rounded-[24px] p-2">
            {/* Volumetric caustic beam & prism caret gliding to active Level 1 */}
            {notch1X !== null && (
              <>
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch1X - 90 }}
                  transition={SPRING}
                  className="lg-caustic-beam pointer-events-none absolute -top-5 left-0 h-8 w-[180px]"
                />
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch1X - 64 }}
                  transition={SPRING}
                  className="lg-ridge-glow pointer-events-none absolute -top-px left-0 h-[2px] w-32 rounded-full"
                />
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch1X - 6 }}
                  transition={SPRING}
                  className="lg-prism-caret pointer-events-none absolute -top-[6px] left-0"
                />
              </>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={pillar.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                onAnimationStart={() => requestAnimationFrame(remeasureNotch2)}
                onAnimationComplete={() => remeasureNotch2()}
                className="flex flex-wrap items-center justify-center gap-1.5"
              >
                {pillar.branches.map((b) => {
                  const isOn = b.id === branch.id;
                  return (
                    <button
                      key={b.id}
                      ref={(el) => {
                        l2Btns.current[b.id] = el;
                      }}
                      type="button"
                      onPointerEnter={(e) => {
                        if (e.pointerType !== "mouse") return;
                        window.clearTimeout(hoverTimer2.current);
                        hoverTimer2.current = window.setTimeout(() => {
                          if (activeL2 !== b.id) setActiveL2(b.id);
                        }, 60);
                      }}
                      onPointerLeave={() => window.clearTimeout(hoverTimer2.current)}
                      onFocus={() => setActiveL2(b.id)}
                      onClick={(e) => {
                        // On touch/mobile, first tap previews Level 3; second tap or mouse click launches
                        if (activeL2 === b.id || e.detail > 0 && window.matchMedia("(hover: hover)").matches) {
                          onNavigate(b.target);
                        } else {
                          setActiveL2(b.id);
                        }
                      }}
                      className="relative cursor-pointer rounded-2xl px-4 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      {isOn && (
                        <motion.span
                          layoutId="tier2-liquid-pill"
                          transition={SPRING}
                          className="lg-deck-pill absolute inset-0 rounded-2xl"
                        />
                      )}
                      <span className={"relative z-10 flex items-center gap-2 " + (isOn ? "text-brand-400" : "text-slate-300 hover:text-fg")}>
                        <span>{pickText(b.title, lang)}</span>
                        <span className="rounded-full bg-brand-500/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {b.leaves.length}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* ── LEVEL 3: Focus Action Lens + Second Gliding Prism Caret ───── */}
        <div className="relative mt-4 flex justify-center">
          <div ref={tier3TrayRef} className="lg-pane-strong relative w-full rounded-[26px] p-5 sm:p-6">
            {/* Second optical caustic beam + prism caret gliding to active Level 2 */}
            {notch2X !== null && (
              <>
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch2X - 75 }}
                  transition={SPRING}
                  className="lg-caustic-beam pointer-events-none absolute -top-4 left-0 h-7 w-[150px]"
                />
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch2X - 56 }}
                  transition={SPRING}
                  className="lg-ridge-glow pointer-events-none absolute -top-px left-0 h-[2px] w-28 rounded-full"
                />
                <motion.div
                  aria-hidden="true"
                  animate={{ x: notch2X - 6 }}
                  transition={SPRING}
                  className="lg-prism-caret pointer-events-none absolute -top-[6px] left-0"
                />
              </>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${pillar.id}-${branch.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-brand-400">
                      <span>{pickText(pillar.title, lang)}</span>
                      <span aria-hidden="true" className="text-slate-400">›</span>
                      <span>{pickText(branch.title, lang)}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-300">
                      {pickText(branch.desc, lang)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(branch.target)}
                    className="shrink-0 cursor-pointer rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-onbrand shadow-lg shadow-brand-600/30 transition hover:bg-brand-500"
                  >
                    {copy.openTool}
                  </button>
                </div>

                {/* Level 3 Quick-Launch Liquid Glass Tiles */}
                <div
                  className={
                    "grid grid-cols-1 gap-2.5 " +
                    (branch.leaves.length >= 3 ? "sm:grid-cols-3" : branch.leaves.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-1")
                  }
                >
                  {branch.leaves.map((leaf, i) => (
                    <motion.button
                      key={leaf.id}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }}
                      onPointerMove={trackSheen}
                      onClick={() => onNavigate(leaf.target)}
                      className="lg-tile lg-sheen group cursor-pointer rounded-2xl p-3.5 text-left outline-none transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-500/45 focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-fg group-hover:text-brand-400 transition-colors">
                          {pickText(leaf.title, lang)}
                        </span>
                        <span className="shrink-0 rounded-full bg-brand-500/12 px-2 py-0.5 font-mono text-[10px] font-medium text-brand-400">
                          {pickText(leaf.badge, lang)}
                        </span>
                      </div>
                      <p className="relative z-10 mt-1 text-xs text-slate-400">
                        {pickText(leaf.meta, lang)}
                      </p>
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* Quiet bottom floating capsule for Theme & Language (NOT a top/side bar) */}
      <div className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2">
        <div className="lg-pane flex items-center gap-1 rounded-full p-1 text-xs">
          {(["glass", "dark", "light"] as const).map((tOpt) => {
            const on = theme === tOpt;
            const label = tOpt === "glass" ? "Liquid Glass" : tOpt === "dark" ? "Dark" : "Light";
            return (
              <button
                key={tOpt}
                type="button"
                onClick={() => onTheme(tOpt)}
                className={
                  "cursor-pointer rounded-full px-2.5 py-1 font-medium transition " +
                  (on ? "bg-brand-600 text-onbrand shadow-sm" : "text-slate-400 hover:text-fg")
                }
              >
                {label}
              </button>
            );
          })}
          <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-control/30" />
          <button
            type="button"
            onClick={() => onLang(nextLang)}
            className="cursor-pointer rounded-full px-2.5 py-1 font-mono font-semibold text-slate-300 transition hover:bg-brand-500/12 hover:text-brand-400"
            title={LANG_META[nextLang].name}
          >
            {lang.toUpperCase()}
          </button>
          <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-control/30" />
          <a
            href={langHome(base, lang)}
            className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 font-medium text-slate-400 no-underline transition hover:bg-brand-500/12 hover:text-fg"
          >
            {copy.classicLabel}
          </a>
        </div>
      </div>
    </div>
  );
}
