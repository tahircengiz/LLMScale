import { useMemo, useState } from "react";
import { KIND_INFO, parseModelName } from "../lib/modelName";
import { useLang } from "../lib/i18n";
import { langHome } from "../lib/langPath";
import { Card, SectionTitle } from "../components/ui";
import { tint } from "../lib/palette";

// A kind's colour is one mid-tone hex for every theme. As text it is pulled
// toward the theme's foreground so it reads on a near-black card and a white
// one alike; as the fill behind white text it is taken darker.
const ink = (c: string) => `color-mix(in oklab, ${c} 58%, var(--color-fg))`;
const solid = (c: string) => `color-mix(in oklab, ${c} 72%, black)`;

const EXAMPLES = [
  "RedHatAI/Qwen3.6-35B-A3B-NVFP4",
  "Qwen/Qwen2.5-7B-Instruct",
  "mistralai/Mixtral-8x7B-Instruct-v0.1",
  "bartowski/Llama-3.1-70B-Instruct-GGUF",
  "Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
  "deepseek-ai/DeepSeek-R1-Distill-Qwen-7B",
];

export function DecodePage() {
  const { lang, t } = useLang();
  const [hfId, setHfId] = useState(EXAMPLES[0]);
  const [active, setActive] = useState<number | null>(null);
  const parsed = useMemo(() => parseModelName(hfId), [hfId]);
  const trimmed = hfId.trim();
  const home = langHome(import.meta.env.BASE_URL, lang);
  const modelQuery = trimmed.includes("/") && !/\s/.test(trimmed) ? `?m=${encodeURIComponent(trimmed)}` : "";

  return (
    <div>
      <p className="mb-6 max-w-2xl text-sm text-slate-400">{t("decode.subtitle")}</p>

      <Card className="mb-5 p-5">
        <SectionTitle step="1" title={t("decode.input")} />
        <input
          dir="ltr"
          value={hfId}
          onChange={(e) => setHfId(e.target.value)}
          spellCheck={false}
          aria-label={t("decode.input")}
          placeholder="org/Model-Name-7B-Instruct-AWQ"
          className="w-full rounded-xl bg-ink-850 px-3 py-2.5 font-mono text-sm text-white ring-1 ring-control outline-none placeholder:text-slate-500 focus:ring-brand-500/60"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setHfId(ex)}
              className={
                "rounded-lg px-2.5 py-1 text-[11px] ring-1 transition " +
                (hfId === ex ? "bg-brand-600 text-onbrand ring-brand-500" : "bg-ink-850 text-slate-300 ring-white/10 hover:bg-white/5")
              }
            >
              {ex.split("/").pop()}
            </button>
          ))}
        </div>
      </Card>

      {parsed.tokens.length > 0 ? (
        <Card className="p-5">
          {/* Colour-coded model name */}
          <div className="text-[11px] uppercase tracking-wide text-slate-400">{t("decode.breakdown")}</div>
          <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2 text-base leading-relaxed">
            {parsed.segments.map((s, k) => {
              if (s.type === "sep") {
                return (
                  <span key={k} className="font-mono text-slate-500">
                    {s.text}
                  </span>
                );
              }
              const color = KIND_INFO[s.kind!].color;
              const on = active === s.i;
              return (
                <button
                  key={k}
                  type="button"
                  onMouseEnter={() => setActive(s.i!)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(s.i!)}
                  onBlur={() => setActive(null)}
                  className="rounded-md border px-2 py-1 font-mono text-sm font-semibold transition"
                  style={
                    on
                      ? { backgroundColor: solid(color), color: "#fff", borderColor: solid(color) }
                      : { backgroundColor: tint(color, 13), color: ink(color), borderColor: tint(color, 33) }
                  }
                >
                  {s.text}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">{t("decode.hint")}</p>

          {/* Meaning cards */}
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {parsed.tokens.map((tok, i) => {
              const info = KIND_INFO[tok.kind];
              const on = active === i;
              return (
                <div
                  key={i}
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  className="rounded-xl border bg-ink-850/40 p-3 transition"
                  style={on ? { borderColor: info.color, backgroundColor: tint(info.color, 8) } : { borderColor: "transparent" }}
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                    <code className="font-mono text-sm font-semibold" style={{ color: ink(info.color) }}>
                      {tok.text}
                    </code>
                    <span className="text-xs font-medium text-slate-300">{t(`decode.kind.${tok.kind}.title`)}</span>
                  </div>
                  <p className={"mt-1 ps-[18px] text-xs transition " + (on ? "text-slate-200" : "text-slate-400")}>
                    {t(`decode.kind.${tok.kind}.desc`)}
                  </p>
                </div>
              );
            })}
          </div>

          {modelQuery && (
            <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
              <a
                href={`${home}${modelQuery}`}
                className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-onbrand no-underline transition hover:bg-brand-500"
              >
                {t("nav.sizing")} →
              </a>
              <a
                href={`${home}vllm.html${modelQuery}`}
                className="rounded-lg bg-ink-850 px-3 py-1.5 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/5"
              >
                {t("nav.vllm")}
              </a>
              <a
                href={`${home}train.html${modelQuery}`}
                className="rounded-lg bg-ink-850 px-3 py-1.5 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/5"
              >
                {t("nav.train")}
              </a>
              <a
                href={`${home}serving.html${modelQuery}`}
                className="rounded-lg bg-ink-850 px-3 py-1.5 text-xs font-medium text-slate-200 no-underline ring-1 ring-white/10 transition hover:bg-white/5"
              >
                {t("nav.serving")}
              </a>
            </div>
          )}
        </Card>
      ) : (
        <Card className="p-5">
          <p className="py-10 text-center text-sm text-slate-400">{t("decode.empty")}</p>
        </Card>
      )}
    </div>
  );
}
