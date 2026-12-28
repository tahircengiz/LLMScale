// A page's date moves when its words do, and only then (scripts/pageDates.ts).
// Run: node scripts/test-page-dates.ts   (reads dist/ too, if there is a build)

import { existsSync, readFileSync } from "node:fs";
import { postLd } from "./feedRender.ts";
import { loadFeed } from "./feedData.ts";
import { dateFor, datesItself, pageText, RECORD, textHash, type PageDates } from "./pageDates.ts";
import { SITE_URL } from "../src/lib/site.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- what counts as the page ---");
const page = ({ title = "KV cache", description = "What it holds.", header = "Menu", body = "1.00 GiB at 8k", footer = "About", href = "/a", script = "1" } = {}) =>
  `<!doctype html><head><title>${title}</title><meta name="description" content="${description}"><script>${script}</script></head><body><header>${header}</header><main class="x"><p>${body}</p><a href="${href}">more</a><script>${script}</script><footer>${footer}</footer></main><footer>${footer}</footer></body>`;
const base = textHash(page());
check("the text is the title, the description and the words of <main>", pageText(page()) === "KV cache What it holds. 1.00 GiB at 8k more", pageText(page()));
check("a number, the title and the description each count", [page({ body: "1.01 GiB at 8k" }), page({ title: "KV" }), page({ description: "Else." })].every((h) => textHash(h) !== base));
check("the header, the footer, an address and a script do not", [page({ header: "Menu, News" }), page({ footer: "Contact" }), page({ href: "https://llmscale.app/a" }), page({ script: "2" })].every((h) => textHash(h) === base));

console.log("\n--- the date ---");
const [old, own, head] = ["2026-10-14T10:00:00+03:00", "2026-12-28T10:00:00+03:00", "2026-12-29T10:00:00+03:00"];
check("same words keep their date, whatever files moved", dateFor("a", own, ["a", old], head) === old);
check("other words take the date of the files that changed", dateFor("b", own, ["a", old], head) === own);
check("a page not published before takes its files' date", dateFor("a", own, undefined, head) === own);
check("changed words never keep or go back before the old date", dateFor("b", old, ["a", own], head) === head && dateFor("b", own, ["a", own], head) === head);

const [post] = loadFeed();
if (post) check("a news post keeps the dates it gives itself", datesItself(JSON.stringify(postLd({ base: "/", home: SITE_URL, href: () => "", url: () => "" }, "en", post))));
check("…but the feed's page, which lists posts by date, is dated by its words", !datesItself('{"@type":"CollectionPage","hasPart":[{"@type":"BlogPosting","datePublished":"2026-10-10T09:41:50Z"}],"dateModified":"2026-12-28T18:56:03+03:00"}'));

const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts.build as string;
const at = (s: string) => scripts.indexOf(`scripts/${s}.ts`);
check("the build dates pages after writing them all and before the sitemap reads the dates",
  ["prerender", "genPages", "genFeed", "gen404"].every((s) => at(s) >= 0 && at(s) < at("pageDates")) && at("pageDates") < at("sitemap"));

console.log("\n--- the built site ---");
if (!existsSync(`dist/${RECORD}`)) console.log(`SKIP  no dist/${RECORD} (no build here, or one without git history)`);
else {
  const record: PageDates = JSON.parse(readFileSync(`dist/${RECORD}`, "utf8"));
  const lastmod = new Map([...readFileSync("dist/sitemap.xml", "utf8").matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)/g)].map((m) => [m[1], m[2]]));
  const undated = [...lastmod.keys()].map((u) => u.slice(SITE_URL.length).replace(/^$|\/$/, "$&index.html")).filter((rel) => !record[rel] && !datesItself(readFileSync(`dist/${rel}`, "utf8")));
  check("every page but the news posts is in the record", lastmod.size > 1000 && undated.length === 0, undated.slice(0, 3).join(", "));
  const off = Object.entries(record).filter(([rel, [hash, since]]) =>
    textHash(readFileSync(`dist/${rel}`, "utf8")) !== hash || lastmod.get(SITE_URL + rel.replace(/(^|\/)index\.html$/, "$1")) !== since);
  check("the record, the pages and the sitemap agree", Object.keys(record).length > 1000 && off.length === 0, `${Object.keys(record).length} pages${off.length ? `; not ${off.slice(0, 3).map(([r]) => r).join(", ")}` : ""}`);
}

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
