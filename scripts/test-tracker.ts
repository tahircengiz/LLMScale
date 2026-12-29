// The visit counter starts with a visitor's first input, not with the page: most
// "visits" were browsers without a person (437 of 468 sessions, 21-27 December 2026).
// Run: node scripts/test-tracker.ts   (checks dist/ too, if there is a build)

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { SITE_HOST } from "../src/lib/site.ts";
import { TRACKER_TAG } from "./shell.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

const entries = readdirSync(".").filter((f) => f.endsWith(".html"));
const tags = entries.map((f) => readFileSync(f, "utf8").match(TRACKER_TAG)?.[0]);
const tag = tags[0] ?? "";
check("every entry carries the same counter tag", entries.length > 10 && tag !== "" && tags.every((t) => t === tag), `${entries.length} entries`);
check("nothing loads the counter by itself", entries.every((f) => !/<script[^>]*\ssrc="https:\/\/stats\./.test(readFileSync(f, "utf8"))));

/** The tag's code on a page of its own. */
function open(session: Record<string, string> = {}, blocked = false) {
  const listeners = new Map<string, (e: object) => void>();
  const added: { src?: string; dataset: Record<string, string>; onload?: () => void }[] = [];
  const events: string[] = [];
  const window = {
    addEventListener: (t: string, f: (e: object) => void) => listeners.set(t, f),
    removeEventListener: (t: string, f: (e: object) => void) => { if (listeners.get(t) === f) listeners.delete(t); },
    dispatchEvent: (e: { type: string }) => events.push(e.type),
  };
  const attr = (k: string) => tag.match(new RegExp(`data-${k}="([^"]*)"`))?.[1] ?? "";
  const sessionStorage = {
    getItem: (k: string) => { if (blocked) throw new Error("denied"); return session[k] ?? null; },
    setItem: (k: string, v: string) => { if (blocked) throw new Error("denied"); session[k] = v; },
  };
  vm.runInNewContext(tag.replace(/^<script[^>]*>|<\/script>$/g, ""), {
    window, sessionStorage, Event: class { type: string; constructor(t: string) { this.type = t; } },
    document: {
      currentScript: { dataset: { src: attr("src"), websiteId: attr("website-id"), domains: attr("domains") } },
      createElement: () => ({ dataset: {} }),
      head: { appendChild: (s: (typeof added)[number]) => added.push(s) },
    },
  });
  return { added, events, session, fire: (type: string, isTrusted = true) => listeners.get(type)?.({ type, isTrusted }) };
}

if (tag) {
  const quiet = open();
  check("a page nobody touches counts nothing", quiet.added.length === 0);
  quiet.fire("pointermove", false);
  check("…nor does an event a script made up", quiet.added.length === 0);
  for (const type of ["pointermove", "pointerdown", "touchstart", "wheel", "keydown"]) {
    const p = open();
    p.fire(type);
    p.fire("keydown");
    check(`${type} starts it, once`, p.added.length === 1);
  }
  const p = open();
  p.fire("wheel");
  const s = p.added[0];
  check("it loads the counter with the site's id, gated to the live host",
    s?.src === "https://stats.delix.dev/u.js" && !!s.dataset.websiteId && s.dataset.domains === SITE_HOST, JSON.stringify(s));
  s?.onload?.();
  check("…and says when events can be sent", p.events.join() === "counter-ready");
  check("the visitor's next page in the same tab counts at once", open(p.session).added.length === 1);
  const denied = open({}, true);
  denied.fire("wheel");
  check("a browser that refuses storage still counts", denied.added.length === 1);
}

// The app's own events, sent before the counter is there, wait for it.
const heard = new Map<string, () => void>();
const sent: string[] = [];
const win: Record<string, unknown> = { addEventListener: (t: string, f: () => void) => heard.set(t, f) };
(globalThis as { window?: unknown }).window = win;
const { track } = await import("../src/lib/analytics.ts");
track("landed", { start: "blank" });
track("activated");
check("events before the counter wait", sent.length === 0 && heard.has("counter-ready"));
win.umami = { track: (e: string) => sent.push(e) };
heard.get("counter-ready")?.();
track("model-view");
check("…then go out in order, once", sent.join() === "landed,activated,model-view", sent.join());
check("the app sends its events only through track()", !readFileSync("src/pages/LearnPage.tsx", "utf8").includes("umami"));

if (existsSync("dist/index.html")) {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") ? [p] : []; });
  const pages = walk("dist").map((p) => readFileSync(p, "utf8")).filter((h) => h.includes("stats.delix.dev"));
  check("every built page waits the same way", pages.length > 1000 && pages.every((h) => h.includes(tag)), `${pages.length} pages`);
} else console.log("SKIP  no dist/ (run npm run build first)");

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
