// Text helpers for the newsroom: feed markup and web pages into plain text, and
// the small normalisations that let two copies of one story be told apart.
// No dependencies — feeds and pages are messy, but what Claude needs from them is
// readable text, not a faithful DOM.

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** CDATA sections hold their text verbatim; everything else is entity-encoded. */
export const unwrapCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

/** The part of a page that is the page: its <article> or <main> when it has a
 *  substantial one, otherwise all of it. Text and links are both read from here,
 *  so a site's navigation and footer do not count as what a post is about. */
export function mainHtml(html: string): string {
  const s = html.replace(/<!--[\s\S]*?-->/g, " ");
  const main = s.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ?? s.match(/<main\b[\s\S]*?<\/main>/i)?.[0];
  return main && main.length > 400 ? main : s;
}

/** Readable text from a web page or an HTML fragment: its main part, without
 *  scripts, styles, navigation or footers, with block boundaries kept as line breaks. */
export function htmlToText(html: string): string {
  const s = mainHtml(html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|section|article|li|ul|ol|h[1-6]|tr|table|blockquote|pre|figure|figcaption)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(s)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Every absolute http(s) link in an HTML fragment or in plain text, in order, once each. */
export function links(s: string): string[] {
  const found = [
    ...[...s.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => decodeEntities(m[1])),
    ...[...s.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)].map((m) => m[0]),
  ];
  const out: string[] = [];
  for (const raw of found) {
    try {
      const u = new URL(raw.replace(/[.,;:]+$/, ""));
      if ((u.protocol === "https:" || u.protocol === "http:") && !out.includes(u.href)) out.push(u.href);
    } catch {
      /* not a URL */
    }
  }
  return out;
}

/** At most `n` characters, cut at a word, marked when cut. */
export function clip(s: string, n: number): string {
  const chars = [...s];
  if (chars.length <= n) return s;
  const cut = chars.slice(0, n).join("");
  const at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > n * 0.5 ? at : n)} …`;
}

/** One URL for one page: no tracking parameters, fragment or trailing slash, lowercase host. */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = "";
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|ref_src$|source$|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
  if (u.protocol === "http:" && !/^(localhost|127\.)/.test(u.hostname)) u.protocol = "https:";
  if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
  return u.href;
}

const TR_FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u" };
/** A file-name slug from a headline: lowercase ASCII words joined by hyphens. */
export function slugify(s: string, maxWords = 6): string {
  return s
    .replace(/[çğıİöşü]/g, (c) => TR_FOLD[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/(\d)\.(\d)/g, "$1-$2")
    .replace(/\./g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join("-");
}

/** The Hugging Face repo a URL points at, if it is a model page: huggingface.co/org/name. */
export function hfRepoOf(raw: string): string | undefined {
  try {
    const u = new URL(raw);
    if (u.hostname.replace(/^www\./, "") !== "huggingface.co") return undefined;
    const [org, name, ...rest] = u.pathname.split("/").filter(Boolean);
    const reserved = ["blog", "datasets", "spaces", "docs", "papers", "collections", "models", "api", "organizations", "posts", "learn", "tasks"];
    if (!org || !name || reserved.includes(org) || (rest.length && !["tree", "blob", "resolve", "discussions"].includes(rest[0]))) return undefined;
    return `${org}/${name}`;
  } catch {
    return undefined;
  }
}

const SIZE = /^\d+(\.\d+)?[bm]$/;
/** Words of a repo name that say how it was built or packed, which a headline leaves out. */
const VARIANT = /^(a\d+(\.\d+)?b|instruct|it|chat|base|hf|gguf|awq|gptq|bnb|mlx|[bf]*[pf]\d+|int\d+|nvfp4|mxfp4|\d+bit|\d{4,})$/;
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9.]+/).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);

/** The repo whose model a headline names, of those a page links; the one named
 *  first when there are several, undefined when it names none. "Kimi K3 on MI355X"
 *  names moonshotai/Kimi-K3; "Qwen3.8 released" does not name Qwen/Qwen3-14B, and a
 *  size in the headline must be the repo's. */
export function subjectRepo(title: string, repos: readonly string[]): string | undefined {
  const said = words(title);
  const sizes = said.filter((w) => SIZE.test(w));
  let best: { repo: string; at: number } | undefined;
  for (const repo of repos) {
    const [org, name = ""] = repo.toLowerCase().split("/");
    const all = words(name);
    const size = all.find((w) => SIZE.test(w));
    if (size && sizes.length && !sizes.includes(size)) continue;
    const core = all.filter((w) => !SIZE.test(w) && !VARIANT.test(w));
    // "NVIDIA-Nemotron-…", "Meta-Llama-…": a headline may leave the maker out.
    const names = [core, ...(core.length > 2 && org.includes(core[0]) ? [core.slice(1)] : [])].map((w) => w.join(""));
    // Words are joined before comparing, so "Qwen 3" and "Qwen3" are the same name.
    const at = said.findIndex((_, i) => said.slice(i).some((_, n) => names.includes(said.slice(i, i + n + 1).join(""))));
    if (at >= 0 && (!best || at < best.at)) best = { repo, at };
  }
  return best?.repo;
}
