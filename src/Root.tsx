import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LangSuggest } from "./components/LangSuggest.tsx";
import { LanguageContext, translate, type Lang } from "./lib/i18n";
import { readUiMode, saveUiMode, type UiMode } from "./lib/uiMode";

/** Put on <html> by each entry's inline bootstrap when the prerendered page in
 *  #root is not what this visitor is about to see — a link carrying its own state.
 *  index.css hides #root while it is set; Root lifts it once the real page is on
 *  screen. scripts/test-invariants.ts pins the entries' copies of this name to this one. */
export const PRERENDER_STALE_CLASS = "prerender-stale";

export interface RootProps {
  lang: Lang;
  /** Initial shell mode pre-resolved by the entry so `?ui=` is read once. */
  initialMode?: UiMode;
  /** Classic top-bar shell (static on SSR, lazy chunk in the browser). */
  classicShell: (props: { onNewUi?: () => void }) => ReactNode;
  /** Client-supplied Liquid Glass shell. Omitted by entry-server.tsx so build-time
   *  SEO prerendering always emits the full semantic classic document + hreflang menu. */
  glassShell?: (props: { lang: Lang; onClassic: () => void }) => ReactNode;
}

/** The app with its language context. Shared by the browser entry (main.tsx) and
 *  the build-time prerender (entry-server.tsx). The language comes from the URL —
 *  /tr/… is Turkish — so both pass it in rather than detecting it here. */
export default function Root({ lang, initialMode, classicShell, glassShell }: RootProps) {
  const [uiMode, setUiMode] = useState<UiMode>(() =>
    glassShell ? (initialMode ?? readUiMode()) : "classic"
  );
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

  const switchToClassic = useCallback(() => {
    saveUiMode("classic");
    setUiMode("classic");
  }, []);

  const switchToGlass = useCallback(() => {
    saveUiMode("glass");
    setUiMode("glass");
  }, []);

  // Effects run after the commit, so the page React rendered has already replaced
  // the prerendered one by now and it is safe to show.
  useEffect(() => {
    document.documentElement.classList.remove(PRERENDER_STALE_CLASS);
  }, []);

  const isGlass = Boolean(glassShell && uiMode === "glass");

  return (
    <LanguageContext.Provider value={{ lang, t }}>
      {isGlass && glassShell
        ? glassShell({ lang, onClassic: switchToClassic })
        : classicShell({ onNewUi: glassShell ? switchToGlass : undefined })}
      <LangSuggest raised={isGlass} />
    </LanguageContext.Provider>
  );
}
