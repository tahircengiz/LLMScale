// Keeps a page's date still until the page itself changes.
//
//   node scripts/pageDates.ts [outDir=dist]          in the build, before sitemap.ts
//   node scripts/pageDates.ts --from-history <file>  rebuilds the record from every past deploy
//
// lastModified.ts dates a page by the files it is made from. Most pages share the
// dictionaries and the page generators, so one new string dated a thousand pages
// "today" while none of their words had moved, and search engines stop reading
// dates like that. Here the words decide: each deploy publishes page-dates.json,
// what every page said (as a hash) and since when, and the next build reads it back
// from the gh-pages branch. Same words, same date; other words, or a new page, the
// date of the files that changed it.
//
// The record lives with the published site, not on main, because it describes what
// was published: nobody has to commit it, and the newsroom's own deploys keep it too.
// Changing what pageText() counts changes every hash; rebuild the record then, and
// build once with PAGE_DATES=<file>.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { lastCommitDate } from "./lastModified.ts";

export const RECORD = "page-dates.json";
const LIVE = "refs/remotes/origin/gh-pages";
/** Each page's file, with the hash of its text and the date (ISO 8601) it has said that since. */
export type PageDates = Record<string, [hash: string, since: string]>;

/** What a page says: its title, description and main text. The header, the footer,
 *  addresses and markup are the site's, not the page's. */
export function pageText(html: string): string {
  const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
  const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1] ?? "";
  const main = html.match(/<main\b[\s\S]*<\/main>/)?.[0] ?? html.slice(Math.max(0, html.indexOf("<body")));
  const words = main.replace(/<(script|style|footer)\b[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");
  return [title, description, words].join("\n").replace(/\s+/g, " ").trim();
}
export const textHash = (html: string) => createHash("sha256").update(pageText(html)).digest("hex").slice(0, 12);

const DATE = /"dateModified":"([^"]+)"/;
/** A news post says itself when it was written and updated. The feed's own page
 *  lists the posts with their dates, but is dated like any other. */
export const datesItself = (html: string) => /"datePublished":"[^"]+","dateModified":/.test(html);

/** The date a built page goes out with. `own` is the one its files give it, `head`
 *  the build's commit: for words that changed although no newer file did (a branch
 *  merged later than it was written). */
export function dateFor(hash: string, own: string, was: PageDates[string] | undefined, head: string): string {
  if (!was) return own;
  if (was[0] === hash) return was[1];
  return Date.parse(own) > Date.parse(was[1]) ? own : head;
}

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith(".html")) yield path;
  }
}

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });

/** The record the live site was published with. */
function published(): PageDates | undefined {
  if (process.env.PAGE_DATES) return JSON.parse(readFileSync(process.env.PAGE_DATES, "utf8"));
  try {
    git("fetch", "-q", "--no-tags", "origin", `+refs/heads/gh-pages:${LIVE}`);
  } catch {
    console.warn("warn  could not fetch gh-pages: dating pages by the last copy of it here");
  }
  try {
    return JSON.parse(git("show", `${LIVE}:${RECORD}`));
  } catch {
    return undefined;
  }
}

function build(outDir: string) {
  const head = lastCommitDate(["."]);
  if (!head) return console.log("skip  page dates: no git history to date pages by");
  const was = published();
  if (!was) console.warn(`warn  no ${RECORD} on gh-pages: every page is dated by its files`);
  const now: PageDates = {};
  let kept = 0;
  for (const path of htmlFiles(outDir)) {
    const html = readFileSync(path, "utf8");
    const own = html.match(DATE)?.[1];
    if (!own || datesItself(html)) continue;
    const rel = relative(outDir, path).replaceAll("\\", "/");
    const hash = textHash(html);
    const since = dateFor(hash, own, was?.[rel], head);
    if (was?.[rel]?.[0] === hash) kept++;
    now[rel] = [hash, since];
    if (since !== own) writeFileSync(path, html.replaceAll(`"dateModified":"${own}"`, `"dateModified":"${since}"`));
  }
  const rows = Object.keys(now).sort().map((rel) => `${JSON.stringify(rel)}:${JSON.stringify(now[rel])}`);
  writeFileSync(join(outDir, RECORD), `{\n${rows.join(",\n")}\n}\n`);
  console.log(`ok    page dates  ${rows.length} pages, ${kept} unchanged since the live site, ${rows.length - kept} new or changed`);
}

/** Walks the deploys from the newest back: a page has said what it says now since
 *  the oldest deploy in the unbroken run that says it. */
function fromHistory(file: string) {
  const deploys = git("log", "--first-parent", "--format=%H %cI", LIVE).trim().split("\n").map((l) => l.split(" "));
  const now: PageDates = {};
  const hashes = new Map<string, string>(); // by blob
  let open: Set<string> | undefined;
  let walked = 0;
  for (const [commit, date] of deploys) {
    const blobs = new Map(git("ls-tree", "-r", commit).trim().split("\n").flatMap((l) => {
      const [meta, path] = l.split("\t");
      return path.endsWith(".html") && (!open || open.has(path)) ? [[path, meta.split(" ")[2]] as const] : [];
    }));
    const unread = [...new Set(blobs.values())].filter((b) => !hashes.has(b));
    const out = execFileSync("git", ["cat-file", "--batch"], { input: unread.join("\n") + "\n", maxBuffer: 1 << 30 });
    for (let at = 0; at < out.length && unread.length; ) {
      const eol = out.indexOf(10, at);
      const [blob, , size] = out.toString("utf8", at, eol).split(" ");
      const html = out.toString("utf8", eol + 1, eol + 1 + Number(size));
      hashes.set(blob, datesItself(html) ? "" : textHash(html));
      at = eol + 2 + Number(size);
    }
    const still = new Set<string>();
    for (const [path, blob] of blobs) {
      const hash = hashes.get(blob)!;
      if (hash === "" || (open && now[path][0] !== hash)) continue;
      now[path] = [hash, date];
      still.add(path);
    }
    open = still;
    walked++;
    if (!open.size) break;
  }
  writeFileSync(file, JSON.stringify(now));
  console.log(`ok    ${file}  ${Object.keys(now).length} pages from ${walked} deploys`);
}

if (import.meta.main) {
  const [first = "dist", file] = process.argv.slice(2);
  if (first === "--from-history") fromHistory(file ?? RECORD);
  else if (existsSync(first)) build(first);
  else throw new Error(`${first}: no build to date`);
}
