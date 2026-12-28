// What search engines and link previews read, checked on the built site.
// Run after a build: node scripts/test-seo.ts [dist]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { SITE_URL } from "../src/lib/site.ts";
import { OG_IMAGE } from "./siteHead.ts";

const outDir = process.argv[2] ?? "dist";
if (!existsSync(join(outDir, "index.html"))) {
  console.log(`SKIP  no ${outDir}/ (run npm run build first)`);
  process.exit(0);
}
let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith(".html")) yield path;
  }
}
const noindex = (html: string) => /<meta\s+name="robots"\s+content="[^"]*noindex/.test(html);
const pages = [...htmlFiles(outDir)]
  .map((path) => ({ rel: relative(outDir, path), html: readFileSync(path, "utf8") }))
  .filter((p) => !noindex(p.html));
/** Names the pages that fail, a few of them. */
const every = (name: string, ok: (html: string, rel: string) => boolean) => {
  const off = pages.filter((p) => !ok(p.html, p.rel)).map((p) => p.rel);
  check(name, pages.length > 1000 && off.length === 0, `${pages.length - off.length} of ${pages.length}${off.length ? `; not ${off.slice(0, 3).join(", ")}` : ""}`);
};

type Node = { "@type"?: string; name?: string; url?: string; [k: string]: unknown };
const nodes = (html: string): Node[] => {
  const out: Node[] = [];
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      out.push(o as Node);
      Object.values(o).forEach(walk);
    }
  };
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) walk(JSON.parse(m[1]));
  return out;
};

console.log("--- the site's name ---");
const home = readFileSync(join(outDir, "index.html"), "utf8");
check("the home page describes the WebSite", nodes(home).some((n) => n["@type"] === "WebSite" && n.name === "LLMScale" && n.url === SITE_URL));
every("every page's WebSite is the one at the root", (html) => nodes(html).filter((n) => n["@type"] === "WebSite").every((n) => n.url === SITE_URL));

console.log("\n--- link previews ---");
const png = readFileSync(join(outDir, "og.png"));
check("og.png is the size the pages say", png.readUInt32BE(16) === OG_IMAGE.width && png.readUInt32BE(20) === OG_IMAGE.height, `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`);
// A post with an image of its own shares that one, whose size is not ours to state.
every("every page sharing og.png gives its size and text", (html) =>
  !html.includes(`property="og:image" content="${SITE_URL}og.png"`) || ["og:image:width", "og:image:height", "og:image:alt", "twitter:image:alt"].every((k) => html.split(`"${k}"`).length === 2));

console.log("\n--- icons ---");
const ico = join(outDir, "favicon.ico");
const touch = join(outDir, "apple-touch-icon.png");
check("favicon.ico is an icon file with a 48 px image", existsSync(ico) && readFileSync(ico).readUInt32LE(0) === 0x00010000 &&
  Array.from({ length: readFileSync(ico).readUInt16LE(4) }, (_, i) => readFileSync(ico)[6 + 16 * i]).includes(48));
check("apple-touch-icon.png is 180 px", existsSync(touch) && readFileSync(touch).readUInt32BE(16) === 180);
every("every page links them", (html) => html.includes('favicon.ico" sizes="32x32"') && html.includes('rel="apple-touch-icon"'));

console.log("\n--- the feed ---");
every("each language's home page names an RSS file that was built", (html, rel) => {
  if (!/^([a-z]{2}\/)?index\.html$/.test(rel)) return true;
  const url = html.match(/<link rel="alternate" type="application\/rss\+xml"[^>]*href="([^"]+)"/)?.[1];
  return url !== undefined && url.startsWith(SITE_URL) && existsSync(join(outDir, url.slice(SITE_URL.length)));
});

console.log("\n--- a page that is not there ---");
const missing = existsSync(join(outDir, "404.html")) ? readFileSync(join(outDir, "404.html"), "utf8") : "";
check("404.html exists and is not indexed", noindex(missing));
check("404.html names no address as its own", missing !== "" && !/rel="canonical"|hreflang="x-default"|property="og:url"/.test(missing));
// GitHub Pages serves it at the missing address, however deep: a relative link would break there.
const links = [...missing.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
check("its links hold at any depth", links.length > 5 && links.every((l) => /^(\/|https:|#)/.test(l)), links.filter((l) => !/^(\/|https:|#)/.test(l)).join(", "));
const dead = links.filter((l) => l.startsWith("/")).filter((l) => !existsSync(join(outDir, l.endsWith("/") ? `${l}index.html` : l.split(/[?#]/)[0])));
check("its links lead somewhere", links.length > 5 && dead.length === 0, dead.join(", "));

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
