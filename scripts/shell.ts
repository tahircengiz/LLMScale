// The frame every static page shares — head, header, footer, styles, the theme
// and the language offer — for the guides (genPages.ts) and the news feed
// (genFeed.ts). One copy, so a page of one kind cannot drift from the other.
// Both wear the app's look (appLook.ts): its themes, header and nav.
//
// The site's base path, canonical host and analytics tag are read back from the
// built index.html instead of keeping second copies of them here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_LANG, ENABLED_LANGS, htmlLangAttrs, LANG_META, type Lang } from "../src/lib/langs.ts";
import { formatGiB, formatNumber, formatParams, localizeDecimals } from "../src/lib/format.ts";
import { SUGGEST } from "../src/lib/langPath.ts";
import { AINOTE_BOOT, APP_CSS, APP_SCRIPT, APP_THEME_BOOT, appFooter, appHeader, appNote, esc, type FrameCtx } from "./appLook.ts";
import { PAGE_TEXT } from "./locales/index.ts";
import { iconTags, ogImageTags } from "./siteHead.ts";

export { esc };

// ── the site, as built ────────────────────────────────────────────────────────
export interface Site {
  home: string;
  base: string;
  tracker: string;
}

/** The visit counter's tag: it loads the counter at the visitor's first input. */
export const TRACKER_TAG = /<script data-src="https:\/\/stats\.delix\.dev\/u\.js"[^>]*>[^<]*<\/script>/;

export function readSite(outDir: string): Site {
  const index = readFileSync(join(outDir, "index.html"), "utf8");
  const home = index.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const base = index.match(/src="([^"]*)assets\//)?.[1];
  const tracker = index.match(TRACKER_TAG)?.[0];
  if (!home || base === undefined || !tracker) throw new Error(`${outDir}/index.html: no canonical, base path or analytics tag to copy`);
  // An ungated tag reports from wherever the file loads (see test-invariants.ts).
  if (!tracker.includes("data-domains=")) throw new Error("the analytics tag is not gated to the live host");
  return { home, base, tracker };
}

// ── formatting ────────────────────────────────────────────────────────────────
// Build-time output formats explicitly: the build machine's locale must not leak
// into a page (it once rendered 131072 as "131.072" on an English one).
export const dec = (lang: Lang, s: string) => localizeDecimals(s, lang);
export const gib = (lang: Lang, n: number) => dec(lang, formatGiB(n));
export const int = (lang: Lang, n: number) => formatNumber(n, lang);
export const params = (lang: Lang, n: number) => dec(lang, formatParams(n));
export const ratio = (lang: Lang, r: number) => `${dec(lang, String(Math.round(r * 10) / 10))}×`;
/** A context length as people say it: 8k, 128k, 1M; Llama 4 Scout's 10,485,760 read "10240k". */
export const ctxK = (c: number) =>
  c >= 1048576 && c % 1048576 === 0 ? `${c / 1048576}M` : c >= 1e6 && c % 1e6 === 0 ? `${c / 1e6}M` : `${c % 1000 === 0 ? c / 1000 : Math.round(c / 1024)}k`;
export const words = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").split(/\s+/).filter(Boolean).length;

/** The browser half of matchLang (src/lib/langPath.ts), for the static pages'
 *  offer: the first of a browser's preferred languages (`n`) among `E`, skipping
 *  Traditional Chinese for the Simplified version. test-langpath.ts runs both on
 *  the same lists. */
export const MATCH_LANG_JS = `function(E,n){for(var i=0;i<n.length;i++){var p=String(n[i]||"").toLowerCase().split(/[-_]/),c=p[0];if(c==="zh"){var s="";for(var j=1;j<p.length;j++)if(p[j]==="hans"||p[j]==="hant"){s=p[j];break}if(s==="hant"||(!s&&(p.indexOf("tw")>0||p.indexOf("hk")>0||p.indexOf("mo")>0)))continue}if(E.indexOf(c)>=0)return c}return null}`;

// ── a guide's content ─────────────────────────────────────────────────────────
// A guide sits in one card in the middle of the page, like the app's panels: the
// reading width of prose, with tables and boxes stepped down the ink ramp inside it.
const GUIDE_CSS = `
.guide{max-width:54rem;margin:0 auto;padding:1.25rem 1.5rem 1.5rem;border-radius:1rem}
.crumbs{font-size:.8125rem;color:var(--faint);margin:0 0 .6rem}
.crumbs a{color:var(--faint)}
.guide h1{font-size:clamp(1.55rem,4vw,2.1rem);line-height:1.15;letter-spacing:-.015em;margin:0 0 .75rem;text-wrap:balance}
.guide h2{font-size:1.15rem;line-height:1.3;letter-spacing:-.01em;margin:2.25rem 0 .6rem;text-wrap:balance}
.guide p{margin:0 0 .9rem;max-width:68ch}
.lede{color:var(--muted)}
.answer{background:var(--inset);border:1px solid var(--line);border-radius:1rem;padding:1.1rem 1.25rem;margin:1.25rem 0}
.cap{font-size:.72rem;text-transform:uppercase;letter-spacing:.07em;color:var(--faint)}
.big{font-size:2.1rem;font-weight:700;line-height:1.1;margin:.25rem 0 .45rem;font-variant-numeric:tabular-nums}
.guide .answer p{margin:0;color:var(--muted);font-size:.9375rem}
.spec{display:flex;flex-wrap:wrap;gap:.4rem;list-style:none;padding:0;margin:.85rem 0 0}
.spec li{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:.05rem .6rem;font-size:.75rem;color:var(--muted)}
/* positioned, so a table's screen-reader text (.sr, absolute) scrolls with it instead of widening the page */
.scroll{position:relative;overflow-x:auto;border:1px solid var(--line);border-radius:.75rem;background:var(--inset)}
.guide table{font-size:.875rem}
.guide th,.guide td{padding:.5rem .75rem;border-bottom:1px solid var(--line);white-space:nowrap}
.guide tbody tr:last-child>*{border-bottom:0}
.guide thead th{background:var(--ink-800)}
.guide td small{display:block;color:var(--faint);font-size:.75rem}
.ok{color:var(--good);font-weight:600}
.no{color:var(--bad)}
.note{font-size:.8125rem;color:var(--faint);margin-top:.6rem}
ul.plain{padding-inline-start:1.1rem;margin:0 0 .9rem}
ul.plain li{margin:.3rem 0}
.links{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;padding:0;margin:.4rem 0 0}
.answer .links{margin-top:.9rem}
.answer .links a:not(.primary){background:var(--card)}
.links a{display:inline-block;background:var(--inset);border:1px solid var(--line);border-radius:.75rem;padding:.35rem .75rem;text-decoration:none;font-size:.875rem}
.links a:hover{border-color:var(--brand)}
.links a.primary{background:var(--brand-600);border-color:transparent;color:var(--onbrand)}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.85em;background:var(--inset);padding:.05em .35em;border-radius:4px}
pre{background:var(--inset);border:1px solid var(--line);border-radius:.6rem;padding:.75rem 1rem;overflow-x:auto;margin:0 0 .9rem;line-height:1.55}
pre code{background:none;padding:0;font-size:.82rem;white-space:pre}
code,pre{direction:ltr;unicode-bidi:isolate}
@media (max-width:40rem){.guide{padding:1rem;margin-inline:-.25rem}}
`.trim();

export type Section = "models" | "gpus" | "concepts" | "feed";

export interface PageSpec {
  lang: Lang;
  /** The languages this page is built in, every enabled one unless said
   *  otherwise: its hreflang links, language menu and offer list these. */
  langs?: readonly Lang[];
  file: string;
  /** A name short enough for the phone menu's bar. */
  label?: string;
  /** The part of the site it belongs to; a page of none is named by its `label`,
   *  or by its h1. */
  section?: Section;
  title: string;
  description: string;
  h1: string;
  crumbs: { name: string; file?: string }[];
  body: string;
  ld?: object;
  /** Kept out of search, with no address of its own to give: the page shown in
   *  place of a missing one. */
  noindex?: boolean;
  /** Styles only this kind of page needs, after the shared ones. */
  css?: string;
  /** More <head> tags, such as a feed's RSS link. */
  head?: string;
  /** "article" unless said otherwise. */
  ogType?: string;
  /** An absolute image URL for social cards; the site's og.png otherwise. */
  ogImage?: string;
  /** The body brings its own <h1> and layout, in place of the guide card with its
   *  breadcrumb trail (which stays in the structured data). */
  bare?: boolean;
  /** A script this kind of page runs, after the shared ones. */
  script?: string;
}

/** The page builder for one built site. `feed` adds the news feed to the nav,
 *  which it only does once there is a post to show. `modified` is when the pages
 *  it builds last changed (lastModified.ts), their dateModified unless a page's
 *  own structured data has one. */
export function createShell(site: Site, { feed, modified }: { feed: boolean; modified?: string }) {
  const href = (lang: Lang, file = "") => `${site.base}${LANG_META[lang].prefix}${file}`;
  const url = (lang: Lang, file = "") => `${site.home}${LANG_META[lang].prefix}${file}`;

  /** The same offer as the app's LangSuggest: shown only when the visitor prefers
   *  another of the page's languages, never a redirect, and remembered either way. */
  function suggestScript(lang: Lang, langs: readonly Lang[], file: string): string {
    const offers = Object.fromEntries(
      langs.filter((l) => l !== lang).map((l) => [l, { ...SUGGEST[l], h: href(l, file), l: LANG_META[l].hreflang, r: LANG_META[l].dir }])
    );
    const data = JSON.stringify({ L: lang, D: DEFAULT_LANG, E: langs, S: offers }).replace(/</g, "\\u003c");
    return `(function(d){var m=${MATCH_LANG_JS};var p=null;try{p=localStorage.getItem("lang")}catch(e){}if(d.E.indexOf(p)<0)p=m(d.E,navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language])||d.D;var o=d.S[p];if(p===d.L||!o)return;var b=document.createElement("div");b.className="langsuggest";b.lang=o.l;b.dir=o.r;b.setAttribute("role","region");b.setAttribute("aria-label",o.text);var s=document.createElement("span");s.textContent=o.text;var a=document.createElement("a");a.href=o.h;a.hreflang=o.l;a.textContent=o.go;a.onclick=function(){try{localStorage.setItem("lang",p)}catch(e){}};var c=document.createElement("button");c.type="button";c.textContent="\\u2715";c.setAttribute("aria-label",o.dismiss);c.onclick=function(){try{localStorage.setItem("lang",d.L)}catch(e){}b.remove()};b.append(s,a,c);document.body.appendChild(b)})(${data});`;
  }

  function page(p: PageSpec): string {
    const c = PAGE_TEXT[p.lang].section;
    const langs = p.langs ?? ENABLED_LANGS;
    if (!langs.includes(p.lang)) throw new Error(`${p.lang}/${p.file}: not among its own languages`);
    const frame: FrameCtx = { lang: p.lang, langs, file: p.file, href, base: site.base, feed };
    // Titles are cut around 60 characters in results; the brand goes first when one
    // runs long, since the words people searched for are the part worth keeping.
    const title = [...`${p.title} | LLMScale`].length <= 60 ? `${p.title} | LLMScale` : p.title;
    if ([...title].length > 60) throw new Error(`${p.lang}/${p.file}: title over 60 characters: ${title}`);
    const breadcrumb = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: p.crumbs.map((cr, i) => ({ "@type": "ListItem", position: i + 1, name: cr.name, item: url(p.lang, cr.file ?? p.file) })),
    };
    const dated = p.ld && modified && !("dateModified" in p.ld) ? { ...p.ld, dateModified: modified } : p.ld;
    const ld = (p.noindex ? [] : [breadcrumb, dated]).map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`).join("\n");
    const crumbs = p.crumbs
      .map((cr, i) => (i < p.crumbs.length - 1 ? `<a href="${href(p.lang, cr.file)}">${esc(cr.name)}</a> › ` : esc(cr.name)))
      .join("");
    const main = p.bare
      ? p.body
      : `<div class="guide card">
<nav class="crumbs" aria-label="${c.crumbs}">${crumbs}</nav>
<h1>${esc(p.h1)}</h1>
${p.body}
</div>`;

    return `<!doctype html>
<html ${htmlLangAttrs(p.lang)}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(p.description)}">
${p.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url(p.lang, p.file)}">
${langs.map((l) => `<link rel="alternate" hreflang="${LANG_META[l].hreflang}" href="${url(l, p.file)}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${url(DEFAULT_LANG, p.file)}">
<meta property="og:url" content="${url(p.lang, p.file)}">
<meta name="robots" content="index, follow, max-image-preview:large">`}
<meta name="author" content="Tahir Ali Cengiz">
<link rel="icon" type="image/svg+xml" href="${site.base}favicon.svg">
${iconTags(site.base).join("\n")}
<meta property="og:type" content="${p.ogType ?? "article"}">
<meta property="og:title" content="${esc(p.h1)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:site_name" content="LLMScale">
<meta property="og:image" content="${p.ogImage ?? `${site.home}og.png`}">
<meta property="og:locale" content="${LANG_META[p.lang].og}">
${langs.filter((l) => l !== p.lang).map((l) => `<meta property="og:locale:alternate" content="${LANG_META[l].og}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.h1)}">
<meta name="twitter:description" content="${esc(p.description)}">
<meta name="twitter:image" content="${p.ogImage ?? `${site.home}og.png`}">
${p.ogImage ? "" : `${ogImageTags(p.lang).join("\n")}\n`}${p.head ? `${p.head}\n` : ""}<script>${APP_THEME_BOOT}${AINOTE_BOOT}</script>
${site.tracker}
<style>${APP_CSS}
${GUIDE_CSS}${p.css ? `\n${p.css}` : ""}</style>
${ld}
</head>
<body>
${appNote(frame)}
${appHeader(frame, p.section === "feed" ? "news" : null, p.section ? c[p.section] : p.label ?? p.h1)}
<main class="fmain">
${main}
</main>
${appFooter(frame)}
<script>${suggestScript(p.lang, langs, p.file)}</script>
<script>${APP_SCRIPT}</script>
${p.script ? `<script>${p.script}</script>\n` : ""}</body>
</html>
`;
  }

  return { href, url, page };
}

/** The static pages' styles and theme bootstrap, for other pages in the site's look (the newsroom's review panel). */
export const SHELL_CSS = `${APP_CSS}\n${GUIDE_CSS}`;
export { APP_THEME_BOOT as THEME_BOOT };
