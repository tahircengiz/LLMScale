import { FEED_HUB } from "../lib/feed";
import { useLang } from "../lib/i18n";
import { pathFor } from "../lib/langPath";
import { ENABLED_LANGS, LANG_META } from "../lib/langs";
import { NAV_HOME, NAV_MENUS } from "../lib/nav";
import { CONCEPTS_HUB, GPUS_HUB, METHODOLOGY_FILE, MODELS_HUB } from "../lib/staticPages";
import { feedLangFor } from "../lib/langs";
import { langHome } from "../lib/langPath";
import { StaticPageLink } from "./StaticPageLink";

const GITHUB_URL = "https://github.com/tahircengiz/LLMScale";
const LINKEDIN_URL = "https://tr.linkedin.com/in/tahircengiz";

/** Every tool but the calculator; the guides and the feed have their own row. */
const TOOLS = NAV_MENUS.flatMap((m) => m.sections.flatMap((s) => s.items)).filter((i) => i.page && !i.feedOnly);

/** The footer of every app page, in both shells: the classic layout (App.tsx) and
 *  Liquid Glass (src/dev/DevApp.tsx). Google indexes the page after running its
 *  JavaScript, so what the default shell leaves out is gone from the index however
 *  complete the prerendered HTML is — these links are how a crawler gets from the
 *  app to the guides, the tools and the other languages.
 *
 *  `tools` adds a row linking every tool, for the Glass shell: its hub and capsule
 *  open tools with buttons, which a crawler does not follow. The classic header
 *  already links them all. */
export function SiteFooter({ tools = false }: { tools?: boolean }) {
  const { t, lang } = useLang();
  return (
    <footer className="mt-8 flex flex-col items-center gap-2 border-t border-white/10 pt-6 text-center text-sm text-slate-400">
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-slate-400">
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-brand-400">
          github.com/tahircengiz/LLMScale
        </a>
        <a href={LINKEDIN_URL} target="_blank" rel="noreferrer" className="hover:text-brand-400">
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
      {tools && (
        <nav aria-label={t("nav.menu")} className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          {/* #sizing opens the calculator itself; without it the address is the hub. */}
          <StaticPageLink file={`${NAV_HOME.file}#sizing`}>{t(NAV_HOME.label)}</StaticPageLink>
          {TOOLS.map((i) => (
            <StaticPageLink key={i.file} file={i.file}>{t(i.label)}</StaticPageLink>
          ))}
        </nav>
      )}
      <nav aria-label={t("footer.guides")} className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        <StaticPageLink file={MODELS_HUB}>{t("footer.models")}</StaticPageLink>
        <StaticPageLink file={GPUS_HUB}>{t("footer.gpus")}</StaticPageLink>
        <StaticPageLink file={CONCEPTS_HUB}>{t("footer.concepts")}</StaticPageLink>
        {__HAS_FEED__ && <StaticPageLink file={FEED_HUB}>{t("footer.feed")}</StaticPageLink>}
        <a
          href={`${langHome(import.meta.env.BASE_URL, feedLangFor(lang))}${METHODOLOGY_FILE}`}
          hrefLang={feedLangFor(lang) !== lang ? LANG_META[feedLangFor(lang)].hreflang : undefined}
          className="hover:text-brand-400"
        >
          {t("footer.methodology")}
        </a>
      </nav>
      <p className="text-xs text-slate-500">{t("footer.privacy")}</p>
    </footer>
  );
}
