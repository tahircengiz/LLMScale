// Guards against silent drift between a source-of-truth list and the places
// that enumerate it by hand. The vLLM GPU picker once listed four hardware
// tiers while the database had five, so a whole tier was unreachable and
// nothing failed. Run: node scripts/test-invariants.ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DICTS } from "../src/locales/index.ts";
import { PAGE_META } from "../src/lib/pageMeta.ts";
import { DEFAULT_LANG, ENABLED_LANGS, LANG_META } from "../src/lib/langs.ts";
import { CONCEPT_FILES, FEATURED_GPU_IDS } from "../src/lib/staticPages.ts";
import { SOURCE_URLS } from "../src/lib/sources.ts";
import { IS_CUSTOM_DOMAIN, SITE_HOST, SITE_URL } from "../src/lib/site.ts";
import { INDEXNOW_KEY, SITE } from "./indexnow.ts";
import { TASKS } from "../src/lib/fit.ts";
import { PRIORITIES, VLLM_TASKS } from "../src/lib/vllm.ts";
import { batchFor, CATEGORY_LABELS, GPUS, GPU_CATEGORIES, MIG_PROFILES, usableGiB } from "../src/lib/gpus.ts";
import { DTYPE_BYTES, DTYPE_LABELS, calculate } from "../src/lib/calc.ts";
import { DEFAULT_STATE, encodeState, isBlankStart } from "../src/lib/urlState.ts";
import { HERO_MODEL_ID, KNOWN_MODELS, findKnownByHfId } from "../src/lib/models.ts";
import {
  DARK_QUERY,
  DEFAULT_THEME,
  DEFAULT_THEME_DARK,
  SWITCHING_CLASS,
  THEMES,
} from "../src/lib/theme.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const root = new URL("../", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, root), "utf8");
const css = read("src/index.css");

// ── 1. the dictionaries stay in step ──────────────────────────────────────
const en = Object.keys(DICTS.en);
// A language with more plural forms than English adds `<key>.<category>` beside an
// English key (countKey in src/lib/dict.ts): its own entries, not drift.
const pluralVariant = (k: string) => /\.(zero|one|two|few|many)$/.test(k) && k.replace(/\.[a-z]+$/, "") in DICTS.en;
for (const lang of ENABLED_LANGS.filter((l) => l !== "en")) {
  const onlyEn = en.filter((k) => !(k in DICTS[lang]));
  const onlyThis = Object.keys(DICTS[lang]).filter((k) => !(k in DICTS.en) && !pluralVariant(k));
  check(`EN and ${lang.toUpperCase()} define the same keys`, onlyEn.length === 0 && onlyThis.length === 0,
    onlyEn.length || onlyThis.length ? `only EN: ${onlyEn.join(", ")} | only ${lang.toUpperCase()}: ${onlyThis.join(", ")}` : `${en.length} keys`);
}

// ── 2. every enumerated set is fully translated, with no stale leftovers ───
const sets: { label: string; members: readonly string[]; prefix: string }[] = [
  { label: "TASKS", members: TASKS, prefix: "fit.task." },
  { label: "VLLM_TASKS", members: VLLM_TASKS, prefix: "vllm.task." },
  { label: "PRIORITIES", members: PRIORITIES, prefix: "vllm.prio." },
  { label: "GPU_CATEGORIES", members: GPU_CATEGORIES, prefix: "cat." },
];
for (const { label, members, prefix } of sets) {
  for (const lang of ENABLED_LANGS) {
    const dict = DICTS[lang];
    const missing = members.filter((m) => !(prefix + m in dict));
    check(`${label} fully covered by ${prefix}* (${lang})`, missing.length === 0, missing.join(", "));
  }
  const stale = Object.keys(DICTS.en)
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length))
    .filter((k) => !members.includes(k));
  check(`no stale ${prefix}* keys`, stale.length === 0, stale.join(", "));
}

// ── 3. the hardware tiers agree with each other ───────────────────────────
const labelled = Object.keys(CATEGORY_LABELS);
check("GPU_CATEGORIES lists every labelled tier",
  labelled.every((c) => (GPU_CATEGORIES as readonly string[]).includes(c)),
  labelled.filter((c) => !(GPU_CATEGORIES as readonly string[]).includes(c)).join(", "));
const emptyTiers = GPU_CATEGORIES.filter((c) => !GPUS.some((g) => g.category === c));
check("every tier has at least one device", emptyTiers.length === 0, emptyTiers.join(", "));

// ── 4. the GPU database is self-consistent ────────────────────────────────
const ids = GPUS.map((g) => g.id);
const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
check("GPU ids are unique", dupes.length === 0, dupes.join(", "));
const orphanMig = Object.keys(MIG_PROFILES).filter((id) => !ids.includes(id));
check("every MIG profile maps to a real GPU", orphanMig.length === 0, orphanMig.join(", "));
const badUnified = GPUS.filter((g) => g.totalGiB !== undefined && g.totalGiB < g.vramGiB);
check("unified devices expose at most their total memory", badUnified.length === 0,
  badUnified.map((g) => g.id).join(", "));
// The app deliberately opens on nothing. This is the property that keeps the
// analytics honest: a model or device the app picks itself is emitted by every
// visitor and every crawler that runs JavaScript, and is then indistinguishable
// from a deliberate choice. Re-introducing a default here would silently put
// that contamination back, so it is pinned rather than left to review.
check("the app opens on no device", DEFAULT_STATE.gpuId === "", DEFAULT_STATE.gpuId);
check("the app opens on no model", DEFAULT_STATE.hfId === "" && DEFAULT_STATE.arch === null);
check("a bare start is recognised as blank", isBlankStart({ ...DEFAULT_STATE }));
// A shared link is the one way state arrives, and it must still be recognised
// as *not* blank — otherwise every visitor from a link counts as an empty entry.
check(
  "a shared link is not a blank start",
  !isBlankStart({ ...DEFAULT_STATE, hfId: HERO_MODEL_ID }),
);

// Nothing may re-seed the empty entry behind the state layer's back.
const sizing = read("src/pages/SizingPage.tsx");
check("SizingPage does not seed a model on a bare visit", !/base\.hfId\s*=/.test(sizing));
// An empty `g=` would still read as a value in the event log.
check("an unset device is left out of the URL entirely", !encodeState({ ...DEFAULT_STATE }).includes("g="));

// The hero is no longer a default, but it is still a real model: the report
// carries it as a *past* default so periods spanning the change stay readable.
const hero = findKnownByHfId(HERO_MODEL_ID);
check("the retired hero is still a known model", !!hero, HERO_MODEL_ID);

// Choosing a device has to emit an event of its own. The report used to infer
// device choice from the last URL, which cannot tell inertia from intent.
const page = read("src/pages/SizingPage.tsx");
check("picking a device fires device-select", page.includes('track("device-select"'));
check("the first interaction is recorded", page.includes('track("activated"'));
check("every arrival is counted, blank or not", page.includes('track("landed"'));

// The analytics tag is copied into every entry by hand, and an ungated one
// reports from wherever the file happens to load. A file:// open of a page put a
// local disk path into the live stats, and `surfaceOf` mapped it to a real
// surface, so it was indistinguishable from a visit. Every localhost preview
// landed in production traffic the same way.
const TRACKER_HOST = SITE_HOST;
const entries = readdirSync(".").filter((f) => f.endsWith(".html"));
const tracked = entries.filter((f) => read(f).includes("stats.delix.dev"));
const ungated = tracked.filter((f) => !read(f).includes(`data-domains="${TRACKER_HOST}"`));
check("every page carrying the tracker gates it to the live host", ungated.length === 0, ungated.join(", "));
check("and the tracker is on every entry", tracked.length === entries.length,
  `${tracked.length} of ${entries.length}`);
// The canonical URL is where that host name comes from; if the site moves to a
// custom domain and this is not moved with it, the stats go silent.
check("the gated host matches the canonical URL", read("index.html").includes(`href="${SITE_URL}"`));
const badCanonical = entries.filter((f) => !read(f).includes(`<link rel="canonical" href="${SITE_URL}`));
check("every entry's canonical URL matches src/lib/site.ts", badCanonical.length === 0, badCanonical.join(", "));
check("robots.txt declares the canonical sitemap", read("public/robots.txt").includes(`Sitemap: ${SITE_URL}sitemap.xml`));
const hasCname = existsSync(new URL("public/CNAME", root));
check("public/CNAME matches custom-domain mode",
  IS_CUSTOM_DOMAIN ? hasCname && read("public/CNAME").trim() === SITE_HOST : !hasCname,
  IS_CUSTOM_DOMAIN ? SITE_HOST : "none (github.io)");

// The glass theme styles the selected card through aria-pressed, which only
// works while GpuFit actually sets it.
const fit = read("src/components/GpuFit.tsx");
check("GpuFit marks the selected card with aria-pressed", fit.includes("aria-pressed={g.id === gpuId}"));
check("the glass rule hangs off that same attribute", css.includes('.gpu-card[aria-pressed="true"]'));
check("the card carries the gpu-card hook", /"gpu-card [^"]*rounded-xl/.test(fit));

// A selected device the model has outgrown stays in the visible grid instead of
// sliding into the collapsed group, where the fit summary would go on describing
// a card nobody can see. The split lives in lib/deviceGrid.ts so it can be tested
// without React (scripts/test-devicegrid.ts); these pin the component to it.
check("GpuFit splits the grid with splitDevices", fit.includes("splitDevices("));
check("the toggle counts only what is still hidden", fit.includes("n: grid.hidden.length"));
check("the over-budget card is marked", fit.includes('data-over-budget={overBudget ? "true" : undefined}'));
// Without this the glass theme would repaint that card in brand colours from
// aria-pressed alone and dress an over-budget device as a healthy one.
check("the glass theme overrides the selection highlight for it", css.includes('.gpu-card[data-over-budget="true"]'));

// ── 5. every precision the engine knows has a label ───────────────────────
const unlabelled = Object.keys(DTYPE_BYTES).filter((d) => !(d in DTYPE_LABELS));
check("every dtype has a label", unlabelled.length === 0, unlabelled.join(", "));

// ── 6. every page is actually built ───────────────────────────────────────
const pages = readdirSync(new URL(".", root)).filter((f) => f.endsWith(".html"));
const viteConfig = read("vite.config.ts");
const inputs = [...viteConfig.matchAll(/new URL\("\.\/([^"]+\.html)"/g)].map((m) => m[1]);
const unbuilt = pages.filter((p) => !inputs.includes(p));
const missingFile = inputs.filter((i) => !pages.includes(i));
check("every .html is a Vite entry", unbuilt.length === 0, unbuilt.join(", "));
check("every Vite entry has a file", missingFile.length === 0, missingFile.join(", "));

console.log("\n--- the bundled model database ---");
// Entries are read from config.json when added, but nothing stops a later
// hand-edit from breaking one, and a wrong preset is worse than no preset.
const dupIds = KNOWN_MODELS.length - new Set(KNOWN_MODELS.map((m) => m.id)).size;
const dupHf = KNOWN_MODELS.length - new Set(KNOWN_MODELS.map((m) => m.hfId.toLowerCase())).size;
check("preset ids are unique", dupIds === 0, `${KNOWN_MODELS.length} models`);
check("preset Hugging Face ids are unique", dupHf === 0);
const malformed = KNOWN_MODELS.filter(
  (m) => !(m.numParams > 0 && m.numLayers > 0 && m.hiddenSize > 0 &&
           m.numAttentionHeads > 0 && m.numKeyValueHeads > 0 &&
           m.numKeyValueHeads <= m.numAttentionHeads)
);
check("every preset has a usable architecture", malformed.length === 0, malformed.map((m) => m.id).join(", "));
// Decode speed reads only the active experts, so a MoE entry without
// activeParams silently reports the dense figure - an 8x error on a 30B-A3B.
const moeNoActive = KNOWN_MODELS.filter((m) => m.isMoE && !m.activeParams);
check("every MoE preset declares its active params", moeNoActive.length === 0, moeNoActive.map((m) => m.id).join(", "));
const overActive = KNOWN_MODELS.filter((m) => m.activeParams && m.activeParams > m.numParams);
check("active params never exceed total", overActive.length === 0);

// A published claim to hold an entry to: openai/gpt-oss-120b's card says it is
// "designed to fit into a single 80GB GPU". It ships natively in 4-bit.
const oss120 = KNOWN_MODELS.find((m) => m.id === "gpt-oss-120b");
if (oss120) {
  const h100 = GPUS.find((g) => g.id === "h100-80")!;
  const need = calculate({
    arch: oss120, weightDtype: "int4", kvDtype: "fp16", contextLength: 8192,
    concurrency: 1, batch: batchFor(h100),
  }).totalGiB;
  check("gpt-oss 120B fits one 80GB card at 4-bit, as its card claims",
    need <= usableGiB(h100, ""), `${need.toFixed(1)} of ${usableGiB(h100, "").toFixed(1)} GiB`);
}

console.log("\n--- the theme bootstrap is identical in every entry ---");
// This script cannot be imported from a module: it has to set the theme class
// before first paint, so every entry carries its own copy. Copies drift — that
// is the bug this whole file exists to catch — so pin them to each other.
const themed = pages.filter((p) => read(p).includes('localStorage.getItem("theme")'));
const bootstraps = new Map<string, string[]>();
for (const p of themed) {
  const body = read(p).match(/var m = localStorage[\s\S]*?classList\.add\([^;]+;/)?.[0] ?? "";
  bootstraps.set(body, [...(bootstraps.get(body) ?? []), p]);
}
check("every themed entry bootstraps the same way", bootstraps.size === 1, `${bootstraps.size} variant(s) across ${themed.length} pages`);
const bootstrap = [...bootstraps.keys()][0] ?? "";
// A first-time visitor has nothing stored, so the fallback branch is the default.
check("the bootstrap default matches DEFAULT_THEME", bootstrap.includes(`: "${DEFAULT_THEME}"`), DEFAULT_THEME);
check("dark is the only theme with no class", !bootstrap.includes('add("dark")'));
check("every theme is reachable from storage", THEMES.every((t) => bootstrap.includes(`"${t}"`)), THEMES.join(", "));
// The bootstrap cannot import preferredTheme() — it runs before any module — so
// it reimplements it, and these pin the reimplementation to the real thing.
check("the bootstrap asks the OS with the same query", bootstrap.includes(DARK_QUERY), DARK_QUERY);
check("an OS asking for dark wins over the default", bootstrap.includes(`? "${DEFAULT_THEME_DARK}"`), DEFAULT_THEME_DARK);
check("the two defaults differ, or following the OS is pointless", DEFAULT_THEME !== DEFAULT_THEME_DARK);

console.log("\n--- the prerendered page is hidden from visitors it would mislead ---");
// Every React entry ships the English, blank-state page in #root (scripts/prerender.ts)
// and main.tsx replaces it. The class that hides it in the meantime is named in four
// places that cannot import each other: each entry's bootstrap, index.css, Root.tsx
// and the build. If any one drifts, a Turkish visitor watches English swap out, or
// the page never becomes visible at all.
const staleClass = read("src/Root.tsx").match(/PRERENDER_STALE_CLASS = "([^"]+)"/)?.[1] ?? "";
check("Root names the class", staleClass.length > 0, staleClass);
const reactEntries = pages.filter((p) => read(p).includes('<div id="root"></div>'));
const staleBoots = new Map<string, string[]>();
for (const p of reactEntries) {
  const body = read(p).match(/if \(location\.search\) document\.documentElement\.classList\.add\("[^"]+"\);/)?.[0] ?? "";
  staleBoots.set(body, [...(staleBoots.get(body) ?? []), p]);
}
const staleBoot = [...staleBoots.keys()][0] ?? "";
check("every React entry carries the same bootstrap", staleBoots.size === 1 && staleBoot !== "",
  `${staleBoots.size} variant(s) across ${reactEntries.length} pages`);
check("the bootstrap sets the class Root lifts", staleBoot.includes(`classList.add("${staleClass}")`));
check("index.css hides #root under that class", css.includes(`.${staleClass} #root`));
// The prerender is in the URL's language, so language is no reason to hide it. A
// bootstrap that still guessed one would hide pages from Turkish browsers for nothing.
check("no entry decides language before React does", reactEntries.every((p) => !read(p).includes("navigator.language")));
check("the build runs the prerender", /vite build --ssr src\/entry-server\.tsx[^"]*node scripts\/prerender\.ts/.test(read("package.json")));
// Every entry is a React app page (including learn.html, the interactive LLM
// Inference Lab), so all entries share the same theme, AiNote and prerender-stale
// bootstraps and take their language from the URL.
check("every root HTML entry is a React app entry", reactEntries.length === pages.length, `${reactEntries.length} of ${pages.length}`);

console.log("\n--- a closed AI notice stays closed ---");
// The notice (src/components/AiNote.tsx) is in every prerendered and static page.
// A visitor who closed it gets a class from each page's bootstrap before first
// paint, so it does not flash in. The key and class are named in places that
// cannot import each other — AiNote.tsx, each entry's bootstrap, index.css and the
// static pages' copy (scripts/appLook.ts) — so pin them here; the static side is
// checked with the rest of appLook below.
const noteSrc = read("src/components/AiNote.tsx");
const noteKey = noteSrc.match(/AINOTE_KEY = "([^"]+)"/)?.[1] ?? "";
const noteClass = noteSrc.match(/AINOTE_OFF_CLASS = "([^"]+)"/)?.[1] ?? "";
check("AiNote names its storage key and class", noteKey !== "" && noteClass !== "", `${noteKey} / ${noteClass}`);
check("AiNote stores the value the bootstraps read", noteSrc.includes('localStorage.setItem(AINOTE_KEY, "off")'));
const noteBoot = `if (localStorage.getItem("${noteKey}") === "off") document.documentElement.classList.add("${noteClass}");`;
const unbooted = reactEntries.filter((p) => !read(p).includes(noteBoot));
check("every React entry hides a closed notice before first paint", noteKey !== "" && unbooted.length === 0, unbooted.join(", "));
check("index.css hides the notice under that class", css.includes(`.${noteClass} .ainote`));
check("the app draws the notice above its header", /<AiNote \/>\s*\{\/\*[^*]*\*\/\}\s*<header/.test(read("src/App.tsx")));
check("AiNote puts sentence.sep between its text and the link, none after the Chinese 。", noteSrc.includes('{t("ainote.text")}{t("sentence.sep")}'));

console.log("\n--- every tool explains itself ---");
// About.tsx counts numbered keys (p1, p2…, f1…, q1…) on the English dictionary,
// so a page with no title or no text would render an empty card, and a question
// without its answer would render a blank <dd>. The en/tr key diff above already
// guarantees Turkish has whatever English has.
const aboutPages = [...(read("src/components/About.tsx").match(/export type AboutPage = ([^;]+);/)?.[1] ?? "")
  .matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
check("About names the pages", aboutPages.length === 12, aboutPages.join(", "));
const aboutGaps = aboutPages.filter((pg) => {
  const has = (k: string) => k in DICTS.en;
  let q = 0;
  while (has(`about.${pg}.q${q + 1}`)) q++;
  const answered = Array.from({ length: q }, (_, i) => has(`about.${pg}.a${i + 1}`)).every(Boolean);
  return !(has(`about.${pg}.title`) && has(`about.${pg}.p1`) && q >= 3 && answered);
});
check("each has a title, text and at least three answered questions", aboutGaps.length === 0, aboutGaps.join(", "));
// The sizing page claimed MLA was not modelled for two weeks after calc.ts began
// modelling it. Copy is where the engine's changes are easiest to leave behind.
const allCopy = ENABLED_LANGS.map((l) => Object.values(DICTS[l]).join(" ")).join(" ");
check("no copy still says MLA is not modelled", !/MLA[^.]*(not yet capture|henüz modellenmemiş)/.test(allCopy));
// The About cards link the papers and repository files their copy cites. A moved
// file leaves a dead link; an arXiv label names its paper by the id its link opens,
// in both languages.
const badSources = Object.entries(SOURCE_URLS).filter(([k, url]) => {
  const labels = ENABLED_LANGS.map((l) => DICTS[l][`source.${k}`]);
  if (labels.some((l) => !l)) return true;
  const arxiv = url.match(/^https:\/\/arxiv\.org\/abs\/(\d{4}\.\d{4,5})$/)?.[1];
  if (arxiv) return !labels.every((l) => l.includes(`arXiv ${arxiv}`));
  const file = url.match(/^https:\/\/github\.com\/tahircengiz\/LLMScale\/blob\/main\/(.+)$/)?.[1];
  return !file || !existsSync(new URL(file, root));
}).map(([k]) => k);
check("every cited source has its label and a target that exists", badSources.length === 0, badSources.join(", "));

console.log("\n--- every language has pages of its own ---");
// scripts/prerender.ts builds <lang>/<entry> from each entry and the head in
// src/lib/pageMeta.ts. An entry with no head in a language fails the build; catch
// it here first, along with a head for a page that no longer exists.
for (const lang of ENABLED_LANGS.filter((l) => l !== DEFAULT_LANG)) {
  const meta = PAGE_META[lang];
  const untranslated = pages.filter((p) => !(p in meta));
  check(`every entry has a ${lang} head`, untranslated.length === 0, untranslated.join(", "));
  const orphaned = Object.keys(meta).filter((f) => !pages.includes(f));
  check(`and no ${lang} head outlives its page`, orphaned.length === 0, orphaned.join(", "));
}
// Search results cut titles around 60 characters; the cut falls on the brand if it
// falls anywhere, but past that it eats the words people searched for.
const longTitles = [
  ...pages.map((p) => [p, read(p).match(/<title>([^<]*)<\/title>/)?.[1] ?? ""]),
  ...ENABLED_LANGS.filter((l) => l !== DEFAULT_LANG).flatMap((l) => Object.entries(PAGE_META[l]).map(([f, m]) => [`${LANG_META[l].prefix}${f}`, m.title])),
].filter(([, title]) => [...title].length > 60);
check("every title fits in 60 characters", longTitles.length === 0, longTitles.map(([f, t]) => `${f} (${[...t].length})`).join(", "));
// Links inside a page stay in its language; feed links fall back to the default
// language on pages whose language has no feed (docs/i18n-plan.md §3.7, D3).
const siteNavSrc = read("src/components/SiteNav.tsx");
check(
  "the header links stay in the page's language and route feed links via feedLangFor",
  siteNavSrc.includes("const targetLang = (i: NavItem) => (i.feedOnly ? feedLangFor(lang) : lang)") &&
    siteNavSrc.includes("const href = (i: NavItem) => `${langHome(base, targetLang(i))}${i.file}`")
);
check(
  "StaticPageLink routes feed links via feedLangFor",
  read("src/components/StaticPageLink.tsx").includes("file.startsWith(FEED_HUB) ? feedLangFor(lang) : lang")
);
check(
  "the static pages' header and footer route feed links via feedLangFor",
  read("scripts/appLook.ts").includes("i.feedOnly ? feedLangFor(lang) : lang") &&
    read("scripts/appLook.ts").includes("const feedTo = feedLangFor(lang)")
);
check(
  "every app layout (including anatomy) renders the footer",
  (read("src/App.tsx").match(/<SiteFooter\b/g) ?? []).length >= 2
);
check(
  "learn.html boots the React app and never links to index.html",
  read("learn.html").includes('<div id="root"></div>') &&
    !read("learn.html").includes('href="index.html"')
);
if (existsSync(new URL(".github/workflows/deploy.yml", root))) {
  check(
    "deploy.yml checks out full git history for dateModified and compareReplay",
    read(".github/workflows/deploy.yml").includes("fetch-depth: 0")
  );
}
// DESIGN.md: the nav folds, it never scrolls. A sideways-scrolling pill clipped
// links mid-word at both edges of a phone.
const navMarkup = read("src/components/SiteNav.tsx").match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? "";
check("the header nav never scrolls sideways", navMarkup !== "" && !navMarkup.includes("overflow-x"));
// On a phone the Menu button opens the list, which takes JavaScript; index.css
// shows the list instead when there is none, by the id the button controls.
check(
  "the phone nav's no-JavaScript fallback names the list the Menu button opens",
  navMarkup.includes('id="site-nav"') && navMarkup.includes('aria-controls="site-nav"') &&
    css.includes("#site-nav {") && css.includes('[aria-controls="site-nav"]')
);
// One nav, two renderers: the app header and the static pages' copy both draw
// from src/lib/nav.ts. Before it, the static copy was a list of its own, and a new
// tool reached the app's header and not the guides'.
const { NAV_MENUS, navPages } = await import("../src/lib/nav.ts");
check("the app header builds its nav from src/lib/nav.ts", read("src/components/SiteNav.tsx").includes('from "../lib/nav"') && !read("src/App.tsx").includes("NAV_GROUPS"));
check("so do the static pages", read("scripts/appLook.ts").includes('from "../src/lib/nav.ts"') && !/export const NAV\b/.test(read("scripts/appLook.ts")));
const navItems = navPages(NAV_MENUS);
const navWords = navItems.flatMap((i) => [i.label, ...(i.desc ? [i.desc] : []), ...(i.more ? [i.more] : [])]).concat(["nav.peek"]).concat(NAV_MENUS.flatMap((m) => [m.label, ...m.sections.flatMap((x) => (x.title ? [x.title] : []))]));
const navUnworded = navWords.filter((k) => ENABLED_LANGS.some((l) => !(k in DICTS[l])));
check("every nav entry has its words in every language", navUnworded.length === 0, navUnworded.join(", "));
check("every menu entry says what the page holds", navItems.filter((i) => i !== navItems[0] && !i.more).length === 0);
const navDead = navItems.filter((i) => i.file !== "" && !inputs.includes(i.file) && !/\/$/.test(i.file)).map((i) => i.file);
check("every nav entry leads to an entry page or a guide hub", navDead.length === 0, navDead.join(", "));
const navMissing = aboutPages.filter((pg) => !navItems.some((i) => i.page === pg));
check("every tool is in the nav", navMissing.length === 0, navMissing.join(", "));
check("so does the calculator's link to the vLLM helper", read("src/components/GpuFit.tsx").includes("${langHome(import.meta.env.BASE_URL, lang)}vllm.html"));

console.log("\n--- the generated model and GPU guides ---");
// scripts/genPages.ts builds a page per preset and per featured GPU, and the app
// links to them by the same ids. A featured id that is not a device would throw in
// the build; one that was renamed would leave the app linking to a 404.
const unknownFeatured = FEATURED_GPU_IDS.filter((id) => !GPUS.some((g) => g.id === id));
check("every featured GPU is a real device", unknownFeatured.length === 0, unknownFeatured.join(", "));
check("the build writes the guides and then the sitemap", /node scripts\/prerender\.ts[^"]*node scripts\/genPages\.ts[^"]*node scripts\/sitemap\.ts/.test(read("package.json")));
check("the build writes the news feed after the guides and before the sitemap", /node scripts\/genPages\.ts[^"]*node scripts\/genFeed\.ts[^"]*node scripts\/sitemap\.ts/.test(read("package.json")));
check("the footer links to the feed only when the build has posts", read("src/components/SiteFooter.tsx").includes("{__HAS_FEED__ && <StaticPageLink file={FEED_HUB}>"));
check("the build writes llms.txt after the sitemap", /node scripts\/sitemap\.ts[^"]*node scripts\/llmsTxt\.ts/.test(read("package.json")));
check("the footer links to both hubs", read("src/components/SiteFooter.tsx").includes("{MODELS_HUB}") && read("src/components/SiteFooter.tsx").includes("{GPUS_HUB}"));
check("a preset links to its page from the calculator", read("src/pages/SizingPage.tsx").includes("modelPageFile(known.id)"));
// The explainers under each tool link to the concept guides by name. A name with
// no file, or a file genPages no longer builds, is a link to nothing.
check("the footer links to the concept guides", read("src/components/SiteFooter.tsx").includes("{CONCEPTS_HUB}"));
const conceptNames = Object.keys(CONCEPT_FILES);
// Only DEEPER names guides; SOURCES beside it names papers and files.
const deeperBlock = read("src/components/About.tsx").match(/const DEEPER[^=]*= \{([\s\S]*?)\n\};/)?.[1] ?? "";
const linkedConcepts = [...deeperBlock.matchAll(/"(kvCache|attention|quantization|[a-zA-Z]+)"(?=[,\]])/g)].map((m) => m[1]).filter((n) => !["sizing","train","fit","anatomy","compare","decode","vllm","config","serving"].includes(n));
check("the explainers name only concept guides that exist", linkedConcepts.length > 0 && linkedConcepts.every((n) => conceptNames.includes(n)), [...new Set(linkedConcepts)].join(", "));
check("every concept guide has its link text in both languages", conceptNames.every((n) => `concept.${n}` in DICTS.en && `concept.${n}` in DICTS.tr));

// The class that suppresses transitions is named in theme.ts, set in App.tsx and
// acted on in index.css. Nothing links those three at build time, and a rename in
// one of them fails silently — the switch would just go back to landing in two
// stages with no error anywhere.
const app = read("src/App.tsx");
check("index.css acts on the switching class", css.includes(`.${SWITCHING_CLASS}`), SWITCHING_CLASS);
check("the rule actually suppresses transitions", css.includes("transition: none !important"));
check("App.tsx sets it by the shared constant, not a literal", app.includes("SWITCHING_CLASS") && !app.includes(`"${SWITCHING_CLASS}"`));

console.log("\n--- the static pages wear the app's theme ---");
// The guides and the news feed are static pages (scripts/genPages.ts, genFeed.ts),
// but they are dressed as the app: same theme bootstrap, same tokens for dark,
// light and glass, same nav. Their copies of those live in scripts/appLook.ts;
// these keep them from drifting.
const { AINOTE_BOOT, APP_CSS, APP_SCRIPT, APP_THEME_BOOT } = await import("./appLook.ts");
check("the static pages hide a closed notice like the entries",
  AINOTE_BOOT.includes(`localStorage.getItem("${noteKey}")==="off"`) && AINOTE_BOOT.includes(`classList.add("${noteClass}")`) &&
  APP_CSS.includes(`.${noteClass} .ainote{display:none}`) && APP_SCRIPT.includes(`localStorage.setItem("${noteKey}","off")`) &&
  APP_SCRIPT.includes(`classList.add("${noteClass}")`));
{
  // Text, then the correction link, joined like two sentences (sentence.sep):
  // docs/i18n/glossary/zh.md and ja.md put no space after 。.
  const { appNote } = await import("./appLook.ts");
  const joint = (lang: "en" | "zh" | "ja") => {
    const html = appNote({ lang, langs: ENABLED_LANGS, file: "index.html", href: (l, f) => `/${l}/${f ?? ""}`, base: "/", feed: false });
    return html.slice(html.indexOf("<p>") + 3, html.indexOf("<a ") + 3);
  };
  check("the static notice: a space before the link in English", joint("en").endsWith("decisions. <a "), joint("en"));
  check("the static notice: no space after 。 in Chinese", joint("zh").endsWith("来源核对。<a "), joint("zh"));
  check("the static notice: no space after 。 in Japanese", joint("ja").endsWith("確認してください。<a "), joint("ja"));
}
check("the static pages run that bootstrap and draw the notice", /<script>\$\{APP_THEME_BOOT\}\$\{AINOTE_BOOT\}<\/script>/.test(read("scripts/shell.ts")) && read("scripts/shell.ts").includes("${appNote(frame)}\n${appHeader("));
check("the static pages bootstrap their theme like the entries",
  APP_THEME_BOOT.includes(`"${DEFAULT_THEME_DARK}":"${DEFAULT_THEME}"`) && APP_THEME_BOOT.includes("classList.add(m)") && APP_THEME_BOOT.includes(DARK_QUERY) && !APP_THEME_BOOT.includes('add("dark")'));
const hex6 = (h: string) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join("")}` : h).toLowerCase();
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--(?:color-)?(ink-\d+|fg|slate-[345]00|brand-[456]00|accent-400)\s*:\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1], hex6(m[2])]));
const cssBlock = (src: string, selector: string) => src.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
for (const [name, appSel, feedSel] of [["dark", "@theme", ":root"], ["light", ".light", ".light"], ["glass", ".glass", ".glass"]] as const) {
  const app = tokens(cssBlock(css, appSel));
  const feed = tokens(cssBlock(APP_CSS, feedSel));
  const off = Object.keys(app).filter((k) => k in feed && feed[k] !== app[k]);
  const missing = ["ink-950", "ink-900", "ink-850", "fg", "brand-400"].filter((k) => k in app && !(k in feed));
  check(`the static pages' ${name} tokens match src/index.css`, Object.keys(app).length > 4 && off.length === 0 && missing.length === 0, [...off.map((k) => `${k} ${feed[k]}≠${app[k]}`), ...missing.map((k) => `${k} missing`)].join(", "));
}
check("the app's nav links to the news once there are posts", read("src/components/SiteNav.tsx").includes("navMenus(__HAS_FEED__)") && NAV_MENUS.some((m) => m.sections.some((x) => x.items.some((i) => i.page === "news" && i.feedOnly))));
check("the nav names the news in both languages", "nav.news" in DICTS.en && "nav.news" in DICTS.tr);

// Google indexes the page as it stands after its JavaScript has run, and the Glass
// shell is what runs by default. It once drew the home page without the explainer
// or a single link: 990 words and 32 links prerendered, 119 and none rendered.
const glassShell = read("src/dev/DevApp.tsx");
check("the Glass shell draws the AI notice once, outside the hub/tool switch", (glassShell.match(/<AiNote \/>/g) ?? []).length === 1 && glassShell.indexOf("<AiNote />") < glassShell.indexOf("<AnimatePresence"));
check("the Glass hub carries the calculator's explainer", glassShell.includes('<About page="sizing" />'));
check("the Glass hub and its tools both carry the footer, with links to the tools", (glassShell.match(/<SiteFooter tools \/>/g) ?? []).length === 2);
check("the Glass language button's name ends in the code it shows", /const label = `[^`]* \$\{lang\.toUpperCase\(\)\}`;/.test(read("src/dev/GlassLangMenu.tsx")) && read("src/dev/GlassLangMenu.tsx").includes("<span>{lang.toUpperCase()}</span>"));
const homeLd = JSON.parse(read("index.html").match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
const hreflangs = ENABLED_LANGS.map((l) => LANG_META[l].hreflang);
check("the home page's structured data names every language", [...homeLd.inLanguage].sort().join() === [...hreflangs].sort().join(), homeLd.inLanguage.join(", "));
check("the IndexNow key file is published under the site and holds the key", existsSync(new URL(`public/${INDEXNOW_KEY}.txt`, root)) && read(`public/${INDEXNOW_KEY}.txt`).trim() === INDEXNOW_KEY);
check("IndexNow submits the canonical site", homeLd.url === SITE);

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
