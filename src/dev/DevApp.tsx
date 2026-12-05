import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LanguageContext, translate, type Lang } from "../lib/i18n";
import { loadDict } from "../lib/dict";
import { setFormatLang } from "../lib/format";
import { langHome } from "../lib/langPath";
import { ENABLED_LANGS, LANG_META } from "../lib/langs";
import { SWITCHING_CLASS, type Theme } from "../lib/theme";
import { About } from "../components/About";
import {
  findBranchByPage,
  pickText,
  type DevTarget,
  type ToolPageId,
} from "./catalog";
import { devCopy } from "./copy";
import type { SpotlightAction } from "./intent";
import { CascadeHub } from "./CascadeHub";
import { SpotlightBar } from "./SpotlightBar";

const SizingPage = lazy(() => import("../pages/SizingPage").then((m) => ({ default: m.SizingPage })));
const FitPage = lazy(() => import("../pages/FitPage").then((m) => ({ default: m.FitPage })));
const ComparePage = lazy(() => import("../pages/ComparePage").then((m) => ({ default: m.ComparePage })));
const AnatomyPage = lazy(() => import("../pages/AnatomyPage").then((m) => ({ default: m.AnatomyPage })));
const TrainPage = lazy(() => import("../pages/TrainPage").then((m) => ({ default: m.TrainPage })));
const ConfigPage = lazy(() => import("../pages/ConfigPage").then((m) => ({ default: m.ConfigPage })));
const DecodePage = lazy(() => import("../pages/DecodePage").then((m) => ({ default: m.DecodePage })));
const ServingPage = lazy(() => import("../pages/ServingPage").then((m) => ({ default: m.ServingPage })));
const VllmPage = lazy(() => import("../pages/VllmPage").then((m) => ({ default: m.VllmPage })));
const PlanPage = lazy(() => import("../pages/PlanPage").then((m) => ({ default: m.PlanPage })));
const GpuComparePage = lazy(() => import("../pages/GpuComparePage").then((m) => ({ default: m.GpuComparePage })));

const THEME_STORAGE_KEY = "llmscale-dev-theme";
const LANG_STORAGE_KEY = "llmscale-dev-lang";

const VALID_PAGES: ReadonlySet<string> = new Set<ToolPageId>([
  "sizing",
  "fit",
  "compare",
  "anatomy",
  "train",
  "config",
  "decode",
  "serving",
  "vllm",
  "plan",
  "gpucompare",
]);

function pageFromHash(): ToolPageId | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "").trim();
  return VALID_PAGES.has(raw) ? (raw as ToolPageId) : null;
}

function pageFromFilename(pathname: string): ToolPageId | null {
  if (pathname.endsWith("gpu-compare.html")) return "gpucompare";
  if (pathname.endsWith("fit.html")) return "fit";
  if (pathname.endsWith("vllm.html")) return "vllm";
  if (pathname.endsWith("decode.html")) return "decode";
  if (pathname.endsWith("anatomy.html")) return "anatomy";
  if (pathname.endsWith("compare.html")) return "compare";
  if (pathname.endsWith("train.html")) return "train";
  if (pathname.endsWith("config.html")) return "config";
  if (pathname.endsWith("serving.html")) return "serving";
  if (pathname.endsWith("plan.html")) return "plan";
  return null;
}

function filenameForPage(page: ToolPageId | null): string {
  if (!page || page === "sizing") return "";
  if (page === "gpucompare") return "gpu-compare.html";
  return `${page}.html`;
}

function renderTool(page: ToolPageId) {
  switch (page) {
    case "sizing":
      return <SizingPage />;
    case "fit":
      return <FitPage />;
    case "compare":
      return <ComparePage />;
    case "anatomy":
      return <AnatomyPage />;
    case "train":
      return <TrainPage />;
    case "config":
      return <ConfigPage />;
    case "decode":
      return <DecodePage />;
    case "serving":
      return <ServingPage />;
    case "vllm":
      return <VllmPage />;
    case "plan":
      return <PlanPage />;
    case "gpucompare":
      return <GpuComparePage />;
  }
}

export function DevApp({ initialLang }: { initialLang: Lang }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document === "undefined") return "glass";
    const c = document.documentElement.classList;
    return c.contains("glass") ? "glass" : c.contains("light") ? "light" : "dark";
  });
  const [activeTool, setActiveTool] = useState<ToolPageId | null>(() => pageFromHash());
  const [mountKey, setMountKey] = useState(0);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayQuery, setOverlayQuery] = useState("");
  const [siblingMenuOpen, setSiblingMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const hubSpotlightRef = useRef<HTMLInputElement>(null);
  const overlaySpotlightRef = useRef<HTMLInputElement>(null);
  const toolScrollRef = useRef<HTMLDivElement>(null);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  const applyTheme = useCallback((next: Theme) => {
    setThemeState(next);
    const root = document.documentElement;
    root.classList.add(SWITCHING_CLASS);
    root.classList.toggle("light", next === "light");
    root.classList.toggle("glass", next === "glass");
    void getComputedStyle(root).transitionProperty;
    root.classList.remove(SWITCHING_CLASS);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const applyLang = useCallback(async (next: Lang) => {
    await loadDict(next);
    setFormatLang(next);
    document.documentElement.lang = next;
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const shareCurrent = useCallback(async () => {
    const url = activeTool
      ? `${window.location.origin}${window.location.pathname}${window.location.search}#${activeTool}`
      : `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }, [activeTool]);

  const navigate = useCallback(
    (target: DevTarget) => {
      setOverlayOpen(false);
      setOverlayQuery("");
      setSiblingMenuOpen(false);

      if (target.kind === "external") {
        const home = langHome(import.meta.env.BASE_URL, lang);
        window.location.href = `${home}${target.file}`;
        return;
      }

      const qs = target.query ? `?${target.query}` : "";
      window.history.pushState(
        { devPage: target.page },
        "",
        `${window.location.pathname}${qs}#${target.page}`
      );
      setActiveTool(target.page);
      setMountKey((k) => k + 1);
      requestAnimationFrame(() => toolScrollRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }));
    },
    [lang]
  );

  const returnToHub = useCallback(() => {
    setOverlayOpen(false);
    setOverlayQuery("");
    setSiblingMenuOpen(false);
    window.history.pushState({ devPage: null }, "", window.location.pathname);
    setActiveTool(null);
  }, []);

  const openClassic = useCallback(() => {
    const home = langHome(import.meta.env.BASE_URL, lang);
    const file = filenameForPage(activeTool);
    const qs = activeTool ? window.location.search : "";
    window.location.href = `${home}${file}${qs}`;
  }, [lang, activeTool]);

  const handleCommand = useCallback(
    (cmd: Extract<SpotlightAction, { kind: "command" }>["command"]) => {
      if (cmd.type === "theme") applyTheme(cmd.value);
      else if (cmd.type === "lang") void applyLang(cmd.value);
      else if (cmd.type === "share") void shareCurrent();
      else if (cmd.type === "classic") openClassic();
    },
    [applyTheme, applyLang, shareCurrent, openClassic]
  );

  // Sync browser Back / Forward gracefully
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const fromState = (e.state as { devPage?: ToolPageId | null } | null)?.devPage;
      const resolved = fromState !== undefined ? fromState : pageFromHash();
      setOverlayOpen(false);
      setSiblingMenuOpen(false);
      setActiveTool(resolved);
      setMountKey((k) => k + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Global keyboard shortcuts: ⌘K / Ctrl+K for Spotlight, Esc to retreat smoothly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (activeTool) {
          setOverlayOpen((open) => !open);
          setSiblingMenuOpen(false);
        } else {
          hubSpotlightRef.current?.focus();
          hubSpotlightRef.current?.select();
        }
      } else if (e.key === "Escape") {
        if (overlayOpen) {
          e.preventDefault();
          setOverlayOpen(false);
          setOverlayQuery("");
        } else if (siblingMenuOpen) {
          e.preventDefault();
          setSiblingMenuOpen(false);
        } else if (activeTool) {
          // Do not steal Escape if user is actively typing inside an input/textarea/select
          const tag = (document.activeElement?.tagName ?? "").toLowerCase();
          if (tag === "input" || tag === "textarea" || tag === "select") {
            (document.activeElement as HTMLElement).blur();
          } else {
            e.preventDefault();
            returnToHub();
          }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTool, overlayOpen, siblingMenuOpen, returnToHub]);

  // Intercept internal cross-tool links (e.g. Sizing -> vLLM / Anatomy / Serving / Config)
  // so clicking them stays seamlessly inside llmscale-dev with zero page reload.
  function handleStageClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = (e.target as HTMLElement | null)?.closest("a");
    if (!anchor || anchor.target === "_blank") return;
    const href = anchor.getAttribute("href");
    if (!href || /^(?:https?:|mailto:|#)/i.test(href)) return;
    try {
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const targetPage = pageFromFilename(url.pathname);
      if (targetPage) {
        e.preventDefault();
        navigate({ kind: "tool", page: targetPage, query: url.search.replace(/^\?/, "") || undefined });
      }
    } catch {
      /* leave link untouched */
    }
  }

  const activeMeta = activeTool ? findBranchByPage(activeTool) : undefined;
  const copy = devCopy(lang);
  const nextLang = ENABLED_LANGS[(ENABLED_LANGS.indexOf(lang) + 1) % 2] ?? ENABLED_LANGS[0];
  const nextTheme: Theme = theme === "glass" ? "dark" : theme === "dark" ? "light" : "glass";

  return (
    <LanguageContext.Provider value={{ lang, t }}>
      <div className="dev-canvas">
        {/* Ambient refractive light orbs */}
        <div className="dev-orb dev-orb-a" aria-hidden="true" />
        <div className="dev-orb dev-orb-b" aria-hidden="true" />
        <div className="dev-orb dev-orb-c" aria-hidden="true" />

        <AnimatePresence mode="wait" initial={false}>
          {activeTool === null ? (
            <motion.div
              key="hub"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97, filter: "blur(6px)" }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <CascadeHub
                lang={lang}
                theme={theme}
                onTheme={applyTheme}
                onLang={(l) => void applyLang(l)}
                onNavigate={navigate}
                onCommand={handleCommand}
                spotlightInputRef={hubSpotlightRef}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`tool-${activeTool}-${mountKey}`}
              ref={toolScrollRef}
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.985 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              onClick={handleStageClick}
              className="relative z-10 min-h-dvh pb-12 pt-20 sm:pt-[5.25rem]"
            >
              <h1 className="sr-only">{t(`h1.${activeTool}`)}</h1>
              <div
                className={
                  "mx-auto max-w-6xl px-4 sm:px-6 " +
                  (activeTool === "anatomy" ? "flex min-h-[calc(100dvh-8rem)] flex-col" : "")
                }
              >
                <Suspense
                  fallback={
                    <div className="lg-pane mx-auto my-20 flex max-w-sm items-center justify-center gap-3 rounded-2xl px-6 py-5 text-sm text-slate-300">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-brand-500" />
                      <span>{copy.preparing}</span>
                    </div>
                  }
                >
                  {renderTool(activeTool)}
                </Suspense>

                <div className="mt-6">
                  <About page={activeTool} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ════════════════════════════════════════════════════════════════
            FLOATING LIQUID GLASS CAPSULE (Top-center inside a tool — Zero Bars)
           ════════════════════════════════════════════════════════════════ */}
        <AnimatePresence>
          {activeTool !== null && (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="fixed top-4 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2 max-w-[calc(100vw-1.5rem)]"
            >
              {/* Compact Liquid Glass Floating Capsule */}
              <div className="lg-pane-strong flex items-center gap-1 rounded-full px-2 py-1.5 text-xs">
                <button
                  type="button"
                  onClick={returnToHub}
                  className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 font-semibold text-fg transition hover:bg-brand-500/12 hover:text-brand-400"
                  title={copy.hubTitle}
                >
                  <span className="h-2 w-2 rounded-full bg-brand-500 shadow-[0_0_10px_var(--color-brand-500)]" />
                  <span>{copy.hubLabel}</span>
                  <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">Esc</span>
                </button>

                {activeMeta && (
                  <>
                    <span aria-hidden="true" className="h-4 w-px bg-control/30" />
                    <button
                      type="button"
                      onClick={() => setSiblingMenuOpen((o) => !o)}
                      className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-brand-400 transition hover:bg-brand-500/12"
                    >
                      <span className="max-w-[120px] truncate sm:max-w-none">{pickText(activeMeta.branch.title, lang)}</span>
                      <svg
                        className={"h-3 w-3 transition-transform " + (siblingMenuOpen ? "rotate-180" : "")}
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      >
                        <path d="M4 6l4 4 4-4" />
                      </svg>
                    </button>
                  </>
                )}

                <span aria-hidden="true" className="h-4 w-px bg-control/30" />

                <button
                  type="button"
                  onClick={() => {
                    setSiblingMenuOpen(false);
                    setOverlayOpen(true);
                  }}
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-slate-300 transition hover:bg-brand-500/12 hover:text-brand-400"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <circle cx="11" cy="11" r="6.8" />
                    <path d="m19.5 19.5-3.4-3.4" />
                  </svg>
                  <span className="hidden sm:inline">Spotlight</span>
                  <span className="font-mono text-[10px] text-slate-400">⌘K</span>
                </button>

                <span aria-hidden="true" className="hidden h-4 w-px bg-control/30 sm:block" />

                <button
                  type="button"
                  onClick={() => applyTheme(nextTheme)}
                  className="hidden cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium text-slate-400 transition hover:bg-brand-500/12 hover:text-fg sm:inline-flex"
                  title={copy.cycleTheme}
                >
                  {theme === "glass" ? "Glass" : theme === "dark" ? "Dark" : "Light"}
                </button>

                <button
                  type="button"
                  onClick={() => void applyLang(nextLang)}
                  className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 font-mono font-semibold text-slate-400 transition hover:bg-brand-500/12 hover:text-brand-400"
                  title={LANG_META[nextLang].name}
                >
                  {lang.toUpperCase()}
                </button>

                <button
                  type="button"
                  onClick={openClassic}
                  className="hidden cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium text-slate-400 transition hover:bg-brand-500/12 hover:text-fg md:inline-flex"
                  title={copy.classicCmdTitle}
                >
                  {copy.classicLabel}
                </button>

                <button
                  type="button"
                  onClick={() => void shareCurrent()}
                  className="cursor-pointer whitespace-nowrap rounded-full bg-brand-600 px-3 py-1.5 font-medium text-onbrand shadow-sm transition hover:bg-brand-500"
                >
                  {copied ? "✓" : copy.shareLabel}
                </button>
              </div>

              {/* Optional sibling-tool popover below the top capsule */}
              <AnimatePresence>
                {siblingMenuOpen && activeMeta && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="lg-pane-strong flex flex-wrap items-center justify-center gap-1 rounded-2xl p-1.5"
                  >
                    {activeMeta.pillar.branches.map((b) => {
                      const on = b.navKey === activeTool;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => navigate(b.target)}
                          className={
                            "cursor-pointer whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition " +
                            (on
                              ? "bg-brand-600 text-onbrand shadow-sm"
                              : "text-slate-300 hover:bg-brand-500/12 hover:text-brand-400")
                          }
                        >
                          {pickText(b.title, lang)}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ════════════════════════════════════════════════════════════════
            FLOATING SPOTLIGHT OVERLAY (When summoned with ⌘K inside a tool)
           ════════════════════════════════════════════════════════════════ */}
        <AnimatePresence>
          {overlayOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setOverlayOpen(false);
                  setOverlayQuery("");
                }
              }}
              className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 px-4 pt-[12vh] backdrop-blur-md"
            >
              <motion.div
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="w-full max-w-2xl"
              >
                <SpotlightBar
                  lang={lang}
                  query={overlayQuery}
                  onQueryChange={setOverlayQuery}
                  autoFocus
                  showHints
                  inputRef={overlaySpotlightRef}
                  onSelect={(action) => {
                    if (action.kind === "navigate") {
                      navigate(action.target);
                    } else {
                      handleCommand(action.command);
                      setOverlayOpen(false);
                      setOverlayQuery("");
                    }
                  }}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </LanguageContext.Provider>
  );
}
