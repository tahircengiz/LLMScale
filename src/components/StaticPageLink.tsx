import type { ReactNode } from "react";
import { FEED_HUB } from "../lib/feed";
import { useLang } from "../lib/i18n";
import { langHome } from "../lib/langPath";
import { feedLangFor, LANG_META } from "../lib/langs";

/** A link to one of the static pages (guides or feed), in the language of the
 *  page it sits on — or the feed's fallback language when this language has no
 *  feed pages (docs/i18n-plan.md §3.7, D3). */
export function StaticPageLink({ file, children }: { file: string; children: ReactNode }) {
  const { lang } = useLang();
  const to = file.startsWith(FEED_HUB) ? feedLangFor(lang) : lang;
  return (
    <a
      href={`${langHome(import.meta.env.BASE_URL, to)}${file}`}
      hrefLang={to !== lang ? LANG_META[to].hreflang : undefined}
      className="inline-block py-1 text-xs font-medium text-brand-400 hover:underline"
    >
      {children}
    </a>
  );
}
