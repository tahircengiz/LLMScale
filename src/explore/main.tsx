import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { LanguageContext, loadDict, translate } from "../lib/i18n";
import { setFormatLang } from "../lib/format";
import { ExploreApp, type Saved } from "./ExploreApp";
import { bootWithHot } from "./claude";

// The artifact is English only (docs/explore-artifact.md, K6): the English
// dictionary is the one the build keeps (vite.explore.config.ts).
const t = (key: string, vars?: Record<string, string | number>) => translate("en", key, vars);
setFormatLang("en");
loadDict("en").then(() =>
  bootWithHot((data) =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <LanguageContext.Provider value={{ lang: "en", t }}>
          <ExploreApp saved={data && typeof data === "object" ? (data as Saved) : null} />
        </LanguageContext.Provider>
      </StrictMode>,
    ),
  ),
);
