// Writes 404.html, which GitHub Pages shows, with a 404 status, at any address the
// site does not have.
//
//   node scripts/gen404.ts [outDir=dist]
//
// There is one for the whole domain, whatever language the address was in, so it
// is in English and links each language's home. It shows at any depth: every link
// in it is absolute.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { FEED_HUB } from "../src/lib/feed.ts";
import { ENABLED_LANGS, LANG_META } from "../src/lib/langs.ts";
import { CONCEPTS_HUB, GPUS_HUB, MODELS_HUB } from "../src/lib/staticPages.ts";
import { loadFeed } from "./feedData.ts";
import { createShell, esc, readSite } from "./shell.ts";

const outDir = process.argv[2] ?? "dist";
const feed = loadFeed().length > 0;
const { href, page } = createShell(readSite(outDir), { feed });
const link = (to: string, text: string, attrs = "") => `<li><a${attrs} href="${to}">${esc(text)}</a></li>`;

const html = page({
  lang: "en",
  langs: ["en"],
  file: "404.html",
  noindex: true,
  title: "Page not found",
  description: "This address has no page on LLMScale.",
  h1: "Page not found",
  crumbs: [{ name: "LLMScale", file: "" }, { name: "Page not found" }],
  body: `<p class="lede">This address has no page. It may have moved, or the link may have a typo.</p>
<ul class="links">${[
    link(href("en"), "VRAM calculator", ' class="primary"'),
    link(href("en", MODELS_HUB), "VRAM by model"),
    link(href("en", GPUS_HUB), "What fits on each GPU"),
    link(href("en", CONCEPTS_HUB), "How LLM memory works"),
    ...(feed ? [link(href("en", FEED_HUB), "LLM Feed")] : []),
  ].join("")}</ul>
<h2>In your language</h2>
<ul class="links">${ENABLED_LANGS.map((l) => link(href(l), LANG_META[l].name, ` hreflang="${LANG_META[l].hreflang}" lang="${LANG_META[l].hreflang}"`)).join("")}</ul>`,
});
writeFileSync(join(outDir, "404.html"), html);
console.log("ok    404.html");
