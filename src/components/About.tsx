import { hasKey, useLang, type Lang } from "../lib/i18n";
import { Card } from "./ui";
import { StaticPageLink } from "./StaticPageLink";
import { CONCEPT_FILES } from "../lib/staticPages";
import { SOURCE_URLS } from "../lib/sources";

export type AboutPage = "sizing" | "train" | "fit" | "anatomy" | "compare" | "decode" | "vllm" | "config" | "serving" | "plan" | "gpucompare" | "learn";

/** The concept guides worth reading after each tool (scripts/concepts.ts). */
const DEEPER: Partial<Record<AboutPage, (keyof typeof CONCEPT_FILES)[]>> = {
  sizing: ["kvCache", "attention", "quantization", "prefillDecode", "moe"],
  train: ["quantization", "fineTuning"],
  anatomy: ["attention", "kvCache", "moe"],
  compare: ["quantization", "moe"],
  decode: ["quantization", "attention"],
  vllm: ["kvCache", "quantization", "prefillDecode"],
  config: ["kvCache", "attention", "quantization"],
  serving: ["quantization", "prefillDecode"],
  plan: ["kvCache", "quantization", "prefillDecode"],
  gpucompare: ["quantization", "prefillDecode"],
  learn: ["kvCache", "attention", "quantization", "prefillDecode", "moe", "fineTuning"],
};

/** The primary sources each page's copy cites (src/lib/sources.ts). */
const SOURCES: Partial<Record<AboutPage, (keyof typeof SOURCE_URLS)[]>> = {
  sizing: ["deepseekV2"],
  train: ["zero", "qlora"],
  fit: ["fitRules"],
  gpucompare: ["gpuSpecs"],
  learn: ["deepseekV2", "gpuSpecs"],
};

/** How many numbered keys of one kind a page has — about.<page>.p1, p2, … — so a
 *  page's text can grow or shrink in the dictionary without touching this file.
 *  Counted on the page's own dictionary, the only one it loads; every language
 *  has the same keys (src/locales/). */
function numbered(lang: Lang, page: AboutPage, kind: "p" | "f" | "q"): number[] {
  const out: number[] = [];
  while (hasKey(lang, `about.${page}.${kind}${out.length + 1}`)) out.push(out.length + 1);
  return out;
}

/** What a page calculates and assumes, and the questions people search for, as
 *  visible text below the tool. It is written from the engine, not around it:
 *  every figure here is one the code produces or a published result it is tested
 *  against. It also gives search engines something to read — the tool itself is
 *  mostly controls and numbers. */
export function About({ page }: { page: AboutPage }) {
  const { t, lang } = useLang();
  const [first, ...rest] = numbered(lang, page, "p");
  const formulas = numbered(lang, page, "f");
  const questions = numbered(lang, page, "q");
  const id = `about-${page}`;

  return (
    <section aria-labelledby={id} className="mt-8">
      <Card className="p-5 sm:p-6">
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          <div className="space-y-3 text-sm leading-relaxed text-slate-300">
            <h2 id={id} className="text-base font-semibold tracking-tight text-white">
              {t(`about.${page}.title`)}
            </h2>
            {first && <p>{t(`about.${page}.p${first}`)}</p>}
            {formulas.length > 0 && (
              <ul className="space-y-1.5 rounded-xl bg-ink-850 p-3 ring-1 ring-white/10">
                {formulas.map((i) => (
                  <li key={i} className="font-mono text-xs leading-relaxed text-slate-300">
                    {t(`about.${page}.f${i}`)}
                  </li>
                ))}
              </ul>
            )}
            {rest.map((i) => (
              <p key={i}>{t(`about.${page}.p${i}`)}</p>
            ))}
          </div>

          {questions.length > 0 && (
            <div>
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("about.faq")}</h3>
              <dl className="mt-3 space-y-4">
                {questions.map((i) => (
                  <div key={i}>
                    <dt className="text-sm font-medium text-white">{t(`about.${page}.q${i}`)}</dt>
                    <dd className="mt-1 text-sm leading-relaxed text-slate-300">{t(`about.${page}.a${i}`)}</dd>
                  </div>
                ))}
              </dl>
              {(DEEPER[page] ?? []).length > 0 && (
                <div className="mt-5">
                  <h3 className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("about.deeper")}</h3>
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {(DEEPER[page] ?? []).map((k) => (
                      <li key={k}>
                        <StaticPageLink file={CONCEPT_FILES[k]}>{t(`concept.${k}`)}</StaticPageLink>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(SOURCES[page] ?? []).length > 0 && (
                <div className="mt-5">
                  <h3 className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("about.sources")}</h3>
                  <ul className="mt-2 space-y-1">
                    {(SOURCES[page] ?? []).map((k) => (
                      <li key={k}>
                        <a href={SOURCE_URLS[k]} target="_blank" rel="noreferrer" className="inline-block py-1 text-xs font-medium text-brand-400 hover:underline">
                          {t(`source.${k}`)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}
