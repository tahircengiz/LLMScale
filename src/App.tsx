import { useEffect, useState } from "react";
import {
  DARK_QUERY,
  SWITCHING_CLASS,
  THEMES,
  preferredTheme,
  themeOnSystemChange,
  type Theme,
} from "./lib/theme";
import { useLang } from "./lib/i18n";
import { SizingPage } from "./pages/SizingPage";
import { FitPage } from "./pages/FitPage";
import { VllmPage } from "./pages/VllmPage";
import { DecodePage } from "./pages/DecodePage";
import { AnatomyPage } from "./pages/AnatomyPage";
import { ComparePage } from "./pages/ComparePage";
import { TrainPage } from "./pages/TrainPage";
import { ConfigPage } from "./pages/ConfigPage";
import { ServingPage } from "./pages/ServingPage";
import { PlanPage } from "./pages/PlanPage";
import { GpuComparePage } from "./pages/GpuComparePage";
import { Badge, Segmented } from "./components/ui";
import { About } from "./components/About";
import { langHome, pathFor } from "./lib/langPath";
import { ENABLED_LANGS, LANG_META } from "./lib/langs";
import { CONCEPTS_HUB, GPUS_HUB, MODELS_HUB } from "./lib/staticPages";
import { FEED_HUB } from "./lib/feed";
import { StaticPageLink } from "./components/StaticPageLink";
import { SiteNav } from "./components/SiteNav";
import { LangMenu } from "./components/LangMenu";
import { AiNote } from "./components/AiNote";

// Footer links.
const GITHUB_URL = "https://github.com/tahircengiz/LLMScale";
const LINKEDIN_URL = "https://tr.linkedin.com/in/tahircengiz";

function currentPage(): "fit" | "sizing" | "vllm" | "decode" | "anatomy" | "compare" | "train" | "config" | "serving" | "plan" | "gpucompare" {
  const p = window.location.pathname;
  // Before compare.html, which this name also ends with.
  if (p.endsWith("gpu-compare.html")) return "gpucompare";
  if (p.endsWith("fit.html")) return "fit";
  if (p.endsWith("vllm.html")) return "vllm";
  if (p.endsWith("decode.html")) return "decode";
  if (p.endsWith("anatomy.html")) return "anatomy";
  if (p.endsWith("compare.html")) return "compare";
  if (p.endsWith("train.html")) return "train";
  if (p.endsWith("config.html")) return "config";
  if (p.endsWith("serving.html")) return "serving";
  if (p.endsWith("plan.html")) return "plan";
  return "sizing";
}

export default function App() {
  const { t, lang } = useLang();
  const page = currentPage();
  const [copied, setCopied] = useState(false);
  // Each entry's inline bootstrap has already put the theme class on <html> before
  // React ran, so read it back instead of deciding the default a second time here.
  // Dark alone leaves no class: it is the :root baseline the tokens are defined on.
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === "undefined") return preferredTheme();
    const c = document.documentElement.classList;
    return c.contains("glass") ? "glass" : c.contains("light") ? "light" : "dark";
  });
  const base = import.meta.env.BASE_URL;
  // Links stay in the language the page is in: /tr/ pages link to /tr/ pages.
  const home = langHome(base, lang);

  function showTheme(next: Theme) {
    setTheme(next);
    const root = document.documentElement;
    root.classList.add(SWITCHING_CLASS);
    root.classList.toggle("light", next === "light");
    root.classList.toggle("glass", next === "glass");
    // Reading a computed style forces the new colours to be resolved while
    // transitions are still off, so re-enabling them below animates nothing.
    void getComputedStyle(root).transitionProperty;
    root.classList.remove(SWITCHING_CLASS);
  }

  /** Picking a theme records it, which is also what stops the OS being followed. */
  function applyTheme(next: Theme) {
    showTheme(next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* localStorage unavailable */
    }
  }

  // Until the visitor picks one, keep following their OS: someone who flips their
  // machine to dark at sunset expects an open tab to come with them. A stored
  // choice outranks this, so the listener no-ops from the moment they choose.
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
  }, []);

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }


  // "Fit" pages fill exactly one viewport (dashboard, no page scroll); other
  // pages keep the classic scrolling document inside the content area.
  const isFit = page === "anatomy";

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <AiNote />
      {/* Above the page, so an open nav menu lies over the cards beneath it. */}
      <header className="relative z-40 shrink-0 border-b border-white/10 px-4 py-2 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a href={home} className="flex items-center gap-2 no-underline">
              <img src={`${base}favicon.svg`} alt="" className="h-7 w-7" />
              <span className="text-lg font-bold tracking-tight text-white">LLMScale</span>
              <Badge tone="good">{t("header.badge")}</Badge>
            </a>
            {/* On a phone the controls drop below the brand and have to hold one
                line: the groups keep their natural width, Share shortens below
                sm, and gap and padding trim below 360px. The wrap is only a
                safety net — a wider system font drops Share whole onto the next
                line rather than pushing the row off-screen. */}
            <div className="flex flex-wrap items-center gap-2 max-[360px]:gap-1.5">
              <a
                href={`${base}llmscale-dev/`}
                onClick={() => {
                  try {
                    localStorage.setItem("llmscale-dev-lang", lang);
                  } catch {
                    /* localStorage unavailable */
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-600/15 px-2.5 py-1.5 text-xs font-medium text-brand-400 no-underline ring-1 ring-inset ring-brand-500/55 transition hover:bg-brand-600/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  className="h-3.5 w-3.5 shrink-0"
                >
                  <path d="M8 1.5l1.45 4.05L13.5 7l-4.05 1.45L8 12.5 6.55 8.45 2.5 7l4.05-1.45L8 1.5z" />
                </svg>
                {t("header.newUi")}
              </a>
              <Segmented<Theme>
                value={theme}
                onChange={applyTheme}
                size="sm"
                nowrap
                options={THEMES.map((v) => ({ value: v, label: t(`theme.${v}`) }))}
              />
              <LangMenu />
              {/* Both labels sit in one grid cell and the idle one only turns
                  invisible, so the button keeps its width while it confirms the
                  copy and nothing beside it moves. A phone has no room for the
                  words, so it shows the tick and leaves them to screen readers. */}
              <button
                type="button"
                onClick={share}
                className="grid shrink-0 whitespace-nowrap rounded-xl bg-brand-600 px-3 py-1.5 text-center text-sm font-medium text-onbrand shadow-lg shadow-brand-600/30 transition hover:bg-brand-500 max-[360px]:px-2.5"
              >
                <span className={"col-start-1 row-start-1" + (copied ? " invisible" : "")}>
                  <span className="sm:hidden">{t("header.shareShort")}</span>
                  <span className="max-sm:hidden">{t("header.share")}</span>
                </span>
                <span className={"col-start-1 row-start-1" + (copied ? "" : " invisible")}>
                  <span aria-hidden="true" className="sm:hidden">✓</span>
                  <span className="max-sm:sr-only">{t("header.shareCopied")}</span>
                </span>
              </button>
            </div>
          </div>
          <SiteNav page={page} />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        {/* Every page needs one h1 naming what it is. The design has no room for a
            visible one — the surfaces open straight into their first card — but a
            document without a top-level heading is a gap for a screen reader as
            much as for a crawler, and there were none on any of the eight. */}
        <h1 className="sr-only">{t(`h1.${page}`)}</h1>
        <div className={"mx-auto max-w-6xl px-4 sm:px-6 " + (isFit ? "flex h-full flex-col py-3" : "py-6")}>
          {page === "vllm" ? (
            <VllmPage />
          ) : page === "fit" ? (
            <FitPage />
          ) : page === "decode" ? (
            <DecodePage />
          ) : page === "anatomy" ? (
            <AnatomyPage />
          ) : page === "compare" ? (
            <ComparePage />
          ) : page === "train" ? (
            <TrainPage />
          ) : page === "config" ? (
            <ConfigPage />
          ) : page === "serving" ? (
            <ServingPage />
          ) : page === "plan" ? (
            <PlanPage />
          ) : page === "gpucompare" ? (
            <GpuComparePage />
          ) : (
            <SizingPage />
          )}

          {!isFit && <About page={page} />}
          {!isFit && <Footer githubUrl={GITHUB_URL} linkedinUrl={LINKEDIN_URL} />}
        </div>
        {/* Anatomy fills the first screen as a dashboard, so its explainer and
            footer sit below the fold instead of squeezing the panels. */}
        {isFit && (
          <div className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
            <About page={page} />
            <Footer githubUrl={GITHUB_URL} linkedinUrl={LINKEDIN_URL} />
          </div>
        )}
      </main>
    </div>
  );
}

function Footer({ githubUrl, linkedinUrl }: { githubUrl: string; linkedinUrl: string }) {
  const { t, lang } = useLang();
  return (
    <footer className="mt-8 flex flex-col items-center gap-2 border-t border-white/10 pt-6 text-center text-sm text-slate-400">
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-slate-400">
        <a href={githubUrl} target="_blank" rel="noreferrer" className="hover:text-brand-400">
          github.com/tahircengiz/LLMScale
        </a>
        <a href={linkedinUrl} target="_blank" rel="noreferrer" className="hover:text-brand-400">
          linkedin.com/tahircengiz
        </a>
        {/* Plain links to this page in the other languages, so the versions link
            to each other in the HTML itself, not only through hreflang. */}
        {ENABLED_LANGS.filter((l) => l !== lang).map((l) => (
          <a key={l} href={pathFor(window.location.pathname, l)} hrefLang={LANG_META[l].hreflang} lang={LANG_META[l].hreflang} className="hover:text-brand-400">
            {LANG_META[l].name}
          </a>
        ))}
      </div>
      <nav aria-label={t("footer.guides")} className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        <StaticPageLink file={MODELS_HUB}>{t("footer.models")}</StaticPageLink>
        <StaticPageLink file={GPUS_HUB}>{t("footer.gpus")}</StaticPageLink>
        <StaticPageLink file={CONCEPTS_HUB}>{t("footer.concepts")}</StaticPageLink>
        {__HAS_FEED__ && <StaticPageLink file={FEED_HUB}>{t("footer.feed")}</StaticPageLink>}
      </nav>
      <p className="text-xs text-slate-500">{t("footer.privacy")}</p>
    </footer>
  );
}
