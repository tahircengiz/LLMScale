import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./dev.css";
import { loadDict } from "../lib/dict";
import { setFormatLang } from "../lib/format";
import { DEFAULT_LANG, ENABLED_LANGS, type Lang } from "../lib/langs";
import { DevApp } from "./DevApp";

const isEnabled = (s: string): s is Lang => (ENABLED_LANGS as readonly string[]).includes(s);

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem("llmscale-dev-lang");
    if (saved && isEnabled(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const raw of prefs) {
    const code = raw?.toLowerCase().split("-")[0];
    if (code && isEnabled(code)) return code;
  }
  return DEFAULT_LANG;
}

const lang = initialLang();
document.documentElement.lang = lang;
setFormatLang(lang);

loadDict(lang).then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <DevApp initialLang={lang} />
    </StrictMode>
  )
);
