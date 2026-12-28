import { lazy, StrictMode, Suspense, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import Root, { PRERENDER_STALE_CLASS } from "./Root.tsx";
import "./index.css";
import { loadDict } from "./lib/dict";
import { setFormatLang } from "./lib/format";
import { langOfPath, toolPageFromPath } from "./lib/langPath";
import { readUiMode, type UiMode } from "./lib/uiMode";
import { preloadPage, type PageId } from "./pages/lazyPages";

// #root arrives holding the page prerendered at build time (scripts/prerender.ts)
// in its URL's language, so a crawler that never runs this still has something
// to read.
//
// createRoot, not hydrateRoot. The prerender is the semantic document with nothing
// chosen; in the browser Liquid Glass (DevApp) is the default shell (with one-click
// fallback to the classic App layout), and shared links carry their own state.
//
// Each shell (Classic App / Liquid Glass DevApp) and each of the 12 tool pages
// lives in its own chunk. Before replacing #root we preload only the page's
// dictionary, the active shell, and — if a tool opens immediately — that single
// tool's chunk, so the prerender stays on screen until the real view is ready.

type ClassicProps = { onNewUi?: () => void };
type GlassProps = { initialLang: ReturnType<typeof langOfPath>; onClassic?: () => void };

let loadedClassic: ComponentType<ClassicProps> | null = null;
let loadedGlass: ComponentType<GlassProps> | null = null;

const loadClassic = () =>
  import("./App.tsx").then((m) => {
    loadedClassic = m.default;
    return { default: m.default };
  });
const loadGlass = () =>
  import("./dev/DevApp.tsx").then((m) => {
    loadedGlass = m.DevApp;
    return { default: m.DevApp };
  });

const LazyClassic = lazy(loadClassic);
const LazyGlass = lazy(loadGlass);

const HASH_PAGES = new Set<PageId>([
  "sizing", "fit", "compare", "anatomy", "train", "config",
  "decode", "serving", "vllm", "plan", "gpucompare", "learn",
]);

function initialPage(mode: UiMode): PageId | null {
  const byPath = toolPageFromPath(window.location.pathname);
  if (byPath) return byPath;
  if (mode === "classic") return "sizing";
  const hash = window.location.hash.replace(/^#/, "").trim() as PageId;
  if (HASH_PAGES.has(hash)) return hash;
  const params = new URLSearchParams(window.location.search);
  params.delete("ui");
  return [...params.keys()].length > 0 ? "sizing" : null;
}

// A chunk that will not load would unmount the whole app. The usual cause is a tab
// left open across a deploy, whose old chunks are gone, so load the page afresh.
// Not twice in ten seconds: a chunk that fails again during startup rejects before
// the render below, and the prerendered page stays on screen.
const RELOADED_AT = "llmscale-chunk-reload";
window.addEventListener("vite:preloadError", () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) >= 10_000) {
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
      window.location.reload();
      return;
    }
  } catch {
    // Without storage a reload could loop.
  }
  // A link with state of its own hides the prerender until the app has rendered.
  document.documentElement.classList.remove(PRERENDER_STALE_CLASS);
});

const lang = langOfPath(window.location.pathname);
const initialMode = readUiMode();
const startPage = initialPage(initialMode);
setFormatLang(lang);

Promise.all([
  loadDict(lang),
  initialMode === "glass" ? loadGlass() : loadClassic(),
  startPage ? preloadPage(startPage) : Promise.resolve(),
]).then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Root
        lang={lang}
        initialMode={initialMode}
        classicShell={({ onNewUi }) => {
          const Comp = loadedClassic;
          if (Comp) return <Comp onNewUi={onNewUi} />;
          return (
            <Suspense fallback={null}>
              <LazyClassic onNewUi={onNewUi} />
            </Suspense>
          );
        }}
        glassShell={({ lang: l, onClassic }) => {
          const Comp = loadedGlass;
          if (Comp) return <Comp initialLang={l} onClassic={onClassic} />;
          return (
            <Suspense fallback={null}>
              <LazyGlass initialLang={l} onClassic={onClassic} />
            </Suspense>
          );
        }}
      />
    </StrictMode>
  )
);
