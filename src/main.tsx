import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Root from "./Root.tsx";
import { DevApp } from "./dev/DevApp.tsx";
import "./index.css";
import { loadDict } from "./lib/dict";
import { setFormatLang } from "./lib/format";
import { langOfPath } from "./lib/langPath";

// #root arrives holding the page prerendered at build time (scripts/prerender.ts)
// in its URL's language, so a crawler that never runs this still has something
// to read.
//
// createRoot, not hydrateRoot. The prerender is the semantic document with nothing
// chosen; in the browser Liquid Glass (DevApp) is the default shell (with one-click
// fallback to the classic App layout), and shared links carry their own state.
//
// The page's dictionary comes first, in a chunk of its own: only this language's
// (src/lib/dict.ts). Until it arrives the prerendered page stays on screen.
const lang = langOfPath(window.location.pathname);
setFormatLang(lang);
loadDict(lang).then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Root
        lang={lang}
        glassShell={({ lang: l, onClassic }) => <DevApp initialLang={l} onClassic={onClassic} />}
      />
    </StrictMode>
  )
);
