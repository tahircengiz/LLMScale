import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GlobeIcon } from "../components/LangMenu";
import { translate } from "../lib/dict";
import { pathFor, rememberLang } from "../lib/langPath";
import { ENABLED_LANGS, LANG_META, type Lang } from "../lib/langs";

interface GlassLangMenuProps {
  lang: Lang;
  direction: "up" | "down";
  /** Optional inline handler (when previewing without URL path switches). */
  onSelect?: (next: Lang) => void;
}

/** Compact 12-language Liquid Glass popover for both the Hub bottom capsule and
 *  the in-tool top capsule. Uses real hreflang links to the matching localized path. */
export function GlassLangMenu({ lang, direction, onSelect }: GlassLangMenuProps) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const base = import.meta.env.BASE_URL;
  const pathname = typeof window !== "undefined" ? window.location.pathname : base;
  const tail = typeof window !== "undefined" ? window.location.search + window.location.hash : "";
  const here = LANG_META[lang];
  // Ends in the code the button shows, as a word of its own: voice control goes by
  // what is on screen, and an accessibility check looks for the word.
  const label = `${translate(lang, "lang.label")}${translate(lang, "colon.sep")}${here.name} ${lang.toUpperCase()}`;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        title={here.name}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-300 transition hover:bg-brand-500/12 hover:text-brand-400"
      >
        <GlobeIcon className="h-3.5 w-3.5 opacity-80" />
        <span>{lang.toUpperCase()}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={translate(lang, "lang.label")}
            initial={{ opacity: 0, y: direction === "up" ? 8 : -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction === "up" ? 6 : -6, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className={
              "lg-pane-strong lg-menu-surface absolute left-1/2 z-50 grid w-[21.5rem] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 grid-cols-2 gap-1 rounded-2xl p-1.5 shadow-2xl " +
              (direction === "up" ? "bottom-full mb-3" : "top-full mt-3")
            }
          >
            {ENABLED_LANGS.map((code) => {
              const meta = LANG_META[code];
              const active = code === lang;
              const href = pathFor(pathname, code) + tail;
              return (
                <a
                  key={code}
                  role="menuitemradio"
                  aria-checked={active}
                  href={href}
                  hrefLang={meta.hreflang}
                  onClick={(e) => {
                    rememberLang(code);
                    setOpen(false);
                    if (onSelect) {
                      e.preventDefault();
                      onSelect(code);
                    }
                  }}
                  className={
                    "flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium no-underline transition " +
                    (active
                      ? "bg-brand-600 text-onbrand shadow-sm"
                      : "text-slate-300 hover:bg-brand-500/12 hover:text-brand-400")
                  }
                >
                  <span className="truncate">{meta.name}</span>
                  <span className={"font-mono text-[10px] " + (active ? "text-onbrand/80" : "text-slate-400")}>
                    {code.toUpperCase()}
                  </span>
                </a>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
