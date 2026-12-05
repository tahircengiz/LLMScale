// Writes sitemap.xml from the built site.
//
//   node scripts/sitemap.ts [outDir=dist]
//
// Runs last in the build. Every page carries a canonical URL and hreflang links to
// each language it is built in — every enabled language for most pages, English
// and Turkish for the news feed — so the sitemap is read off the pages rather than
// listed by hand — a hand list is how a new page goes unsubmitted. It also refuses
// to write one if a page points at a version that was never built, or if two
// versions of a page disagree about which versions there are: hreflang only
// counts when every version names the same set. Each
// URL's <lastmod> is read off the page too: its structured data's dateModified
// (see lastModified.ts); a page without one goes without.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const outDir = process.argv[2] ?? "dist";

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith(".html")) yield path;
  }
}

type Page = { rel: string; canonical: string; alternates: Record<string, string>; modified?: string; hrefs: string[] };
const pages: Page[] = [];
for (const path of htmlFiles(outDir)) {
  const html = readFileSync(path, "utf8");
  if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const alternates = Object.fromEntries(
    [...html.matchAll(/<link rel="alternate" hreflang="([A-Za-z-]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]])
  );
  const own = html.match(/<html lang="([A-Za-z-]+)"/)?.[1];
  if (!canonical || !own || !alternates[own] || !alternates["x-default"]) {
    throw new Error(`${path}: needs a canonical URL, a language, and hreflang for that language and x-default`);
  }
  if (alternates[own] !== canonical) {
    throw new Error(`${path}: its canonical ${canonical} is not its own ${own} version ${alternates[own]}`);
  }
  const modified = html.match(/"dateModified":"([^"]+)"/)?.[1];
  const markup = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  const hrefs = [...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]);
  pages.push({ rel: relative(outDir, path).replaceAll("\\", "/"), canonical, alternates, modified, hrefs });
}

const byUrl = new Map(pages.map((p) => [p.canonical, p]));
const same = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([l, u]) => b[l] === u);
for (const p of pages) {
  for (const target of Object.values(p.alternates)) {
    const other = byUrl.get(target);
    if (!other) throw new Error(`${p.canonical} names ${target} as a version, but no such page was built`);
    if (!same(p.alternates, other.alternates)) throw new Error(`${p.canonical} and ${target} name different sets of language versions`);
  }
}

// The home page first, then the rest in address order, each page's languages side by side.
// The home page is the root index.html — told by its file, since every hub's
// address ends in a slash too (guessing from the address once put the concepts
// hub first).
const home = pages.find((p) => p.rel === "index.html")?.canonical;
if (!home) throw new Error(`${outDir}/index.html: no home page to list first`);

// Every internal <a href> must lead to a file that was actually built, and never
// to a non-canonical index.html path (use ./ or the directory URL instead).
const homeUrl = new URL(home);
for (const p of pages) {
  for (const rawHref of p.hrefs) {
    if (!rawHref || /^(?:#|mailto:|javascript:|tel:)/i.test(rawHref)) continue;
    const target = new URL(rawHref.replaceAll("&amp;", "&"), p.canonical);
    if (target.origin !== homeUrl.origin) continue;
    if (!target.pathname.startsWith(homeUrl.pathname)) {
      throw new Error(`${p.rel}: internal link "${rawHref}" escapes ${home}`);
    }
    const sub = decodeURIComponent(target.pathname.slice(homeUrl.pathname.length));
    if (sub === "index.html" || sub.endsWith("/index.html")) {
      throw new Error(`${p.rel}: internal link "${rawHref}" uses index.html instead of the canonical directory URL`);
    }
    const file = sub === "" || sub.endsWith("/") ? `${sub}index.html` : sub;
    if (!existsSync(join(outDir, file))) {
      throw new Error(`${p.rel}: broken internal link "${rawHref}" (${file} was not built)`);
    }
  }
}
pages.sort((a, b) =>
  a.canonical === home ? -1 : b.canonical === home ? 1 : a.alternates["x-default"].localeCompare(b.alternates["x-default"]) || a.canonical.localeCompare(b.canonical)
);

// In the order the page lists them: its languages, then x-default.
const links = (a: Record<string, string>) =>
  Object.entries(a).map(([l, u]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join("");
writeFileSync(
  join(outDir, "sitemap.xml"),
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...pages.map((p) => `  <url><loc>${p.canonical}</loc>${p.modified ? `<lastmod>${p.modified}</lastmod>` : ""}${links(p.alternates)}</url>`),
    "</urlset>",
    "",
  ].join("\n")
);
console.log(`ok    sitemap.xml  ${pages.length} URLs, ${pages.filter((p) => p.modified).length} with <lastmod>`);
