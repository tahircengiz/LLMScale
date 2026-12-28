// What search engines and link previews read, checked on the built site.
// Run after a build: node scripts/test-seo.ts [dist]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { SITE_BASE, SITE_URL } from "../src/lib/site.ts";
import { DEFAULT_LANG, ENABLED_LANGS, LANG_META, type Lang } from "../src/lib/langs.ts";
import { AUTHOR_SAME_AS, OG_IMAGE, OG_IMAGE_ALT, SITE_SAME_AS } from "./siteHead.ts";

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
const topNodes = (html: string): Node[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const parsed = JSON.parse(m[1]);
    return Array.isArray(parsed) ? (parsed as Node[]) : [parsed as Node];
  });
const nodes = (html: string): Node[] => {
  const out: Node[] = [];
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      out.push(o as Node);
      Object.values(o).forEach(walk);
    }
  };
  for (const n of topNodes(html)) walk(n);
  return out;
};
const langOfRel = (rel: string): Lang => {
  const first = rel.split("/")[0];
  return (ENABLED_LANGS.find((l) => LANG_META[l].prefix === `${first}/`) ?? DEFAULT_LANG) as Lang;
};
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

console.log("--- the site's name & structured data ---");
const home = readFileSync(join(outDir, "index.html"), "utf8");
check("the home page describes the WebSite", nodes(home).some((n) => n["@type"] === "WebSite" && n.name === "LLMScale" && n.url === SITE_URL));
check("the home page WebSite and WebApplication link sameAs profiles",
  topNodes(home).some((n) => n["@type"] === "WebSite" && Array.isArray(n.sameAs) && SITE_SAME_AS.every((u) => (n.sameAs as string[]).includes(u))) &&
  topNodes(home).some((n) => n["@type"] === "WebApplication" && Array.isArray(n.sameAs) && SITE_SAME_AS.every((u) => (n.sameAs as string[]).includes(u))));
check("the home page author links sameAs profiles",
  topNodes(home).some((n) => {
    const a = n.author as { sameAs?: string[] } | undefined;
    return Array.isArray(a?.sameAs) && AUTHOR_SAME_AS.every((u) => a.sameAs!.includes(u));
  }));
check("the home page WebApplication links isPartOf WebSite",
  topNodes(home).some((n) => n["@type"] === "WebApplication" && (n.isPartOf as Node | undefined)?.url === SITE_URL));
every("every page's WebSite is the one at the root", (html) => nodes(html).filter((n) => n["@type"] === "WebSite").every((n) => n.url === SITE_URL));
every("every TechArticle carries description, mainEntityOfPage, image and publisher", (html) =>
  topNodes(html).filter((n) => n["@type"] === "TechArticle").every((n) => {
    const pub = n.publisher as { "@type"?: string; sameAs?: string[]; logo?: { url?: string } } | undefined;
    const img = n.image as { "@type"?: string; url?: string } | undefined;
    return typeof n.description === "string" && n.description.length > 0 &&
      typeof n.mainEntityOfPage === "string" && n.mainEntityOfPage.startsWith(SITE_URL) &&
      img?.["@type"] === "ImageObject" && typeof img.url === "string" && img.url.startsWith(SITE_URL) &&
      pub?.["@type"] === "Organization" && pub.logo?.url === `${SITE_URL}apple-touch-icon.png` &&
      Array.isArray(pub.sameAs) && SITE_SAME_AS.every((u) => pub.sameAs!.includes(u));
  }));
check("methodology.html and tr/methodology.html exist with TechArticle and llms.txt reference",
  ["methodology.html", "tr/methodology.html"].every((f) => {
    if (!existsSync(join(outDir, f))) return false;
    const html = readFileSync(join(outDir, f), "utf8");
    const types = new Set(topNodes(html).map((n) => n["@type"]));
    return types.has("TechArticle") && types.has("BreadcrumbList");
  }) && readFileSync(join(outDir, "llms.txt"), "utf8").includes(`${SITE_URL}methodology.html`));
every("every BlogPosting carries image and publisher", (html) =>
  topNodes(html).filter((n) => n["@type"] === "BlogPosting").every((n) => {
    const pub = n.publisher as { "@type"?: string; logo?: { url?: string } } | undefined;
    const img = n.image as { "@type"?: string; url?: string } | undefined;
    return img?.["@type"] === "ImageObject" && typeof img.url === "string" && img.url.startsWith(SITE_URL) &&
      pub?.["@type"] === "Organization" && pub.logo?.url === `${SITE_URL}apple-touch-icon.png`;
  }));

every("no page shows a value that was never computed", (html) =>
  !/\bundefined\b|\bNaN\b|\[object Object\]/.test(html.replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")));

console.log("\n--- link previews & meta descriptions ---");
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
every("every page has a meta description of at most 160 characters", (html) => {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1];
  if (!m) return false;
  const len = [...unesc(m)].length;
  return len >= 40 && len <= 160;
});
const png = readFileSync(join(outDir, "og.png"));
check("og.png is the size the pages say", png.readUInt32BE(16) === OG_IMAGE.width && png.readUInt32BE(20) === OG_IMAGE.height, `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`);
// A post with an image of its own shares that one, whose size is not ours to state.
every("every page sharing og.png gives its size and localized alt text", (html, rel) => {
  if (!html.includes(`property="og:image" content="${SITE_URL}og.png"`)) return true;
  const alt = escAttr(OG_IMAGE_ALT[langOfRel(rel)]);
  return ["og:image:width", "og:image:height", "og:image:alt", "twitter:image:alt"].every((k) => html.split(`"${k}"`).length === 2) &&
    html.includes(`property="og:image:alt" content="${alt}"`) &&
    html.includes(`name="twitter:image:alt" content="${alt}"`);
});

console.log("\n--- icons ---");
const ico = join(outDir, "favicon.ico");
const touch = join(outDir, "apple-touch-icon.png");
check("favicon.ico is an icon file with a 48 px image", existsSync(ico) && readFileSync(ico).readUInt32LE(0) === 0x00010000 &&
  Array.from({ length: readFileSync(ico).readUInt16LE(4) }, (_, i) => readFileSync(ico)[6 + 16 * i]).includes(48));
check("apple-touch-icon.png is 180 px", existsSync(touch) && readFileSync(touch).readUInt32BE(16) === 180);
every("every page links icons with absolute paths", (html) =>
  html.includes(`href="${SITE_BASE}favicon.svg"`) &&
  !html.includes('href="favicon.svg"') &&
  !html.includes('href="../favicon.svg"') &&
  html.includes('favicon.ico" sizes="32x32"') &&
  html.includes('rel="apple-touch-icon"'));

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
