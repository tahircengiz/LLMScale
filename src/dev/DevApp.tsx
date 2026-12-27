import "./glass.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LanguageContext, translate, type Lang } from "../lib/i18n";
import { langHome, langOfPath, pathFor, rememberLang, toolPageFromPath } from "../lib/langPath";
import {
  DARK_QUERY,
  SWITCHING_CLASS,
  preferredTheme,
  themeOnSystemChange,
  type Theme,
} from "../lib/theme";
import { About } from "../components/About";
import { AiNote } from "../components/AiNote";
import { SiteFooter } from "../components/SiteFooter";
import {
  findBranchByPage,
  pickText,
  type DevTarget,
  type ToolPageId,
} from "./catalog";
import { devCopy } from "./copy";
import { GlassLangMenu } from "./GlassLangMenu";
import type { SpotlightAction } from "./intent";
import { CascadeHub } from "./CascadeHub";
import { SpotlightBar } from "./SpotlightBar";

import { SizingPage } from "../pages/SizingPage";
import { FitPage } from "../pages/FitPage";
import { ComparePage } from "../pages/ComparePage";
import { AnatomyPage } from "../pages/AnatomyPage";
import { TrainPage } from "../pages/TrainPage";
import { ConfigPage } from "../pages/ConfigPage";
import { DecodePage } from "../pages/DecodePage";
import { ServingPage } from "../pages/ServingPage";
import { VllmPage } from "../pages/VllmPage";
import { PlanPage } from "../pages/PlanPage";
import { GpuComparePage } from "../pages/GpuComparePage";
import { LearnPage } from "../pages/LearnPage";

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
  "learn",
]);

function pageFromHash(hash: string): ToolPageId | null {
  const raw = hash.replace(/^#/, "").trim();
  return VALID_PAGES.has(raw) ? (raw as ToolPageId) : null;
}

function pageFromFilename(pathname: string): ToolPageId | null {
  return toolPageFromPath(pathname);
}

function isIndexPath(pathname: string, home: string): boolean {
  const cleanHome = home.endsWith("/") ? home : `${home}/`;
  return (
    pathname === cleanHome ||
    pathname === cleanHome.slice(0, -1) ||
    pathname === `${cleanHome}index.html`
  );
}

function hasToolQuery(search: string): boolean {
  if (!search || search === "?") return false;
  try {
    const params = new URLSearchParams(search);
    params.delete("ui");
    return [...params.keys()].length > 0;
  } catch {
    return false;
  }
}

function resolveToolFromLocation(): ToolPageId | null {
  if (typeof window === "undefined") return null;
  const byFile = pageFromFilename(window.location.pathname);
  if (byFile) return byFile;
  const byHash = pageFromHash(window.location.hash);
  if (byHash) return byHash;
  // Shared calculator links (/?m=..., /tr/?wd=fp8&...) open the VRAM calculator directly.
  if (hasToolQuery(window.location.search)) return "sizing";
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
    case "learn":
      return <LearnPage />;
  }
}

export interface DevAppProps {
  initialLang: Lang;
  /** Switches to the classic top-bar shell in place while preserving URL and tool state. */
  onClassic?: () => void;
}

export function DevApp({ initialLang, onClassic }: DevAppProps) {
  const lang = initialLang;
  const base = import.meta.env.BASE_URL;
  const home = langHome(base, lang);

  // Mirror App.tsx: inline bootstrap already applied the stored/OS theme class to <html>.
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document === "undefined") return preferredTheme();
    const c = document.documentElement.classList;
    return c.contains("glass") ? "glass" : c.contains("light") ? "light" : "dark";
  });
  const [activeTool, setActiveTool] = useState<ToolPageId | null>(() => resolveToolFromLocation());
  const [mountKey, setMountKey] = useState(0);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayQuery, setOverlayQuery] = useState("");
  const [siblingMenuOpen, setSiblingMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // The home page's own title, or its heading when the visit began on a tool's page.
  const hubTitleRef = useRef<string>(
    typeof document !== "undefined" && isIndexPath(window.location.pathname, home) ? document.title : `${translate(lang, "h1.sizing")} | LLMScale`
  );
  const hubSpotlightRef = useRef<HTMLInputElement>(null);
  const overlaySpotlightRef = useRef<HTMLInputElement>(null);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  const showTheme = useCallback((next: Theme) => {
    setThemeState(next);
    const root = document.documentElement;
    root.classList.add(SWITCHING_CLASS);
    root.classList.toggle("light", next === "light");
    root.classList.toggle("glass", next === "glass");
    void getComputedStyle(root).transitionProperty;
    root.classList.remove(SWITCHING_CLASS);
  }, []);

  const applyTheme = useCallback(
    (next: Theme) => {
      showTheme(next);
      try {
        localStorage.setItem("theme", next);
      } catch {
        /* localStorage unavailable */
      }
    },
    [showTheme]
  );

  // Follow OS colour-scheme changes until the visitor picks a theme explicitly.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(DARK_QUERY);
    const follow = (e: MediaQueryListEvent) => {
      let chosen: string | null = null;
      try {
        chosen = localStorage.getItem("theme");
      } catch {
        /* localStorage unavailable */
      }
      const next = themeOnSystemChange(chosen, e.matches);
      if (next) showTheme(next);
    };
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, [showTheme]);

  // Keep <title> synced with the active tool on client-side SPA navigation.
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    document.title = activeTool ? `${translate(lang, `nav.${activeTool}`)} | LLMScale` : hubTitleRef.current;
  }, [activeTool, lang]);

  const switchLangUrl = useCallback((next: Lang) => {
    rememberLang(next);
    const tail = window.location.search + window.location.hash;
    window.location.href = pathFor(window.location.pathname, next) + tail;
  }, []);

  const shareCurrent = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }, []);

  const navigate = useCallback(
    (target: DevTarget) => {
      setOverlayOpen(false);
      setOverlayQuery("");
      setSiblingMenuOpen(false);

      if (target.kind === "external") {
        window.location.href = `${home}${target.file}`;
        return;
      }

      const qs = target.query ? `?${target.query}` : "";
      const nextUrl =
        target.page === "sizing"
          ? `${home}${qs || "#sizing"}`
          : `${home}${filenameForPage(target.page)}${qs}`;

      window.history.pushState({ devPage: target.page }, "", nextUrl);
      setActiveTool(target.page);
      setMountKey((k) => k + 1);
      // The window is what scrolls; a link in the footer is clicked from far down it.
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [home]
  );

  const returnToHub = useCallback(() => {
    setOverlayOpen(false);
    setOverlayQuery("");
    setSiblingMenuOpen(false);
    window.history.pushState({ devPage: null }, "", home);
    setActiveTool(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [home]);

  const openClassic = useCallback(() => {
    if (onClassic) {
      onClassic();
      return;
    }
    const file = filenameForPage(activeTool);
    const params = new URLSearchParams(activeTool ? window.location.search : "");
    params.set("ui", "classic");
    window.location.href = `${home}${file}?${params.toString()}`;
  }, [onClassic, home, activeTool]);

  const handleCommand = useCallback(
    (cmd: Extract<SpotlightAction, { kind: "command" }>["command"]) => {
      if (cmd.type === "theme") applyTheme(cmd.value);
      else if (cmd.type === "lang") switchLangUrl(cmd.value);
      else if (cmd.type === "share") void shareCurrent();
      else if (cmd.type === "classic") openClassic();
    },
    [applyTheme, switchLangUrl, shareCurrent, openClassic]
  );

  // Sync browser Back / Forward across Hub and canonical tool URLs.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const fromState = (e.state as { devPage?: ToolPageId | null } | null)?.devPage;
      const resolved = fromState !== undefined ? fromState : resolveToolFromLocation();
      setOverlayOpen(false);
      setSiblingMenuOpen(false);
      setActiveTool(resolved);
      setMountKey((k) => k + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Global keyboard shortcuts: ⌘K / Ctrl+K for Spotlight, Esc to retreat smoothly.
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

  // Intercept internal cross-tool links (e.g. Sizing -> vLLM / Anatomy / Config -> Sizing)
  // so transitions stay seamless inside the Liquid Glass shell with zero page reload.
  function handleStageClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = (e.target as HTMLElement | null)?.closest("a");
    if (!anchor || anchor.target === "_blank") return;
    const href = anchor.getAttribute("href");
    if (!href || /^(?:https?:|mailto:|#)/i.test(href)) return;
    try {
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (langOfPath(url.pathname) !== lang) return;
      const query = url.search.replace(/^\?/, "") || undefined;
      const targetPage = pageFromFilename(url.pathname);
      if (targetPage) {
        e.preventDefault();
        navigate({ kind: "tool", page: targetPage, query });
      } else if (isIndexPath(url.pathname, home)) {
        e.preventDefault();
        if (hasToolQuery(url.search) || pageFromHash(url.hash) === "sizing") {
          navigate({ kind: "tool", page: "sizing", query });
        } else {
          returnToHub();
        }
      }
    } catch {
      /* leave link untouched */
    }
  }

  const activeMeta = activeTool ? findBranchByPage(activeTool) : undefined;
  const copy = devCopy(lang);
  const nextTheme: Theme = theme === "glass" ? "dark" : theme === "dark" ? "light" : "glass";

  return (
    <LanguageContext.Provider value={{ lang, t }}>
      <div className="dev-canvas flex flex-col">
        {/* Ambient refractive light orbs */}
        <div className="dev-orb dev-orb-a" aria-hidden="true" />
        <div className="dev-orb dev-orb-b" aria-hidden="true" />
        <div className="dev-orb dev-orb-c" aria-hidden="true" />

        {/* In the page flow, above the hub and every tool; it scrolls away with the page. */}
        <div className="relative z-10 -order-2">
          <AiNote />
        </div>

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
                onClassic={openClassic}
                onNavigate={navigate}
                onCommand={handleCommand}
                spotlightInputRef={hubSpotlightRef}
              />
              {/* Below the hub's first screen: what the calculator computes, its
                  questions, and links to every page. This address is the site's
                  home page, and without them it renders as a few buttons. */}
              <div className="relative z-10 mx-auto max-w-6xl px-4 pb-24 sm:px-6" onClick={handleStageClick}>
                <About page="sizing" />
                <SiteFooter tools />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`tool-${activeTool}-${mountKey}`}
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
                {renderTool(activeTool)}

                <div className="mt-6">
                  <About page={activeTool} />
                </div>
                <SiteFooter tools />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ════════════════════════════════════════════════════════════════
            FLOATING LIQUID GLASS CAPSULE (Top-center inside a tool — Zero Bars)
           ════════════════════════════════════════════════════════════════ */}
        {/* Sticky, not fixed: the capsule starts below the AI notice, however many lines
            it takes, and holds the top of the screen once the notice has scrolled away. */}
        <div className="sticky top-0 z-40 -order-1 h-0">
        <AnimatePresence>
          {activeTool !== null && (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="absolute top-4 left-1/2 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col items-center gap-2"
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
                      aria-expanded={siblingMenuOpen}
                      className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-brand-400 transition hover:bg-brand-500/12"
                    >
                      <span className="max-w-[110px] truncate sm:max-w-none">{pickText(activeMeta.branch.title, lang)}</span>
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
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium text-slate-300 transition hover:bg-brand-500/12 hover:text-brand-400 sm:px-3"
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
                  {t(`theme.${theme}`)}
                </button>

                <GlassLangMenu lang={lang} direction="down" />

                <button
                  type="button"
                  onClick={openClassic}
                  className="hidden cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium text-slate-400 transition hover:bg-brand-500/12 hover:text-fg sm:inline-flex"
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
        </div>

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
                role="dialog"
                aria-modal="true"
                aria-label={copy.spotlightAria}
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
