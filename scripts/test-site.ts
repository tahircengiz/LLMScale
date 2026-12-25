// Unit tests for site origin config and custom-domain cutover tooling.
// Run: node scripts/test-site.ts

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  GITHUB_PAGES_BASE,
  GITHUB_PAGES_HOST,
  HISTORICAL_HOSTS,
  IS_CUSTOM_DOMAIN,
  PRODUCTION_HOSTS,
  SITE_BASE,
  SITE_HOST,
  SITE_URL,
} from "../src/lib/site.ts";
import { applyOrPlanDomain, normalizeDomain, rewriteRobots, rewriteSiteModule } from "./set-domain.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- src/lib/site.ts ---");
check("SITE_URL is composed from SITE_HOST and SITE_BASE", SITE_URL === `https://${SITE_HOST}${SITE_BASE}`, SITE_URL);
check("SITE_BASE starts and ends with a slash", SITE_BASE.startsWith("/") && SITE_BASE.endsWith("/"), SITE_BASE);
check("PRODUCTION_HOSTS includes current host and GitHub Pages history",
  PRODUCTION_HOSTS.includes(SITE_HOST) && PRODUCTION_HOSTS.includes(GITHUB_PAGES_HOST),
  PRODUCTION_HOSTS.join(", "));
check("IS_CUSTOM_DOMAIN agrees with SITE_HOST", IS_CUSTOM_DOMAIN === (SITE_HOST !== GITHUB_PAGES_HOST));
check("HISTORICAL_HOSTS preserves GitHub Pages", HISTORICAL_HOSTS.includes(GITHUB_PAGES_HOST));

console.log("\n--- normalizeDomain ---");
const apex = normalizeDomain("https://LLMScale.app/");
check("normalizes custom apex domain to root base", apex.host === "llmscale.app" && apex.base === "/" && apex.isCustom && !apex.isSubdomain);
const sub = normalizeDomain("llmscale.delix.dev");
check("recognizes subdomain under delix.dev", sub.host === "llmscale.delix.dev" && sub.base === "/" && sub.isCustom && sub.isSubdomain);
const gh = normalizeDomain(GITHUB_PAGES_HOST);
check("GitHub Pages defaults to /LLMScale/ base", gh.base === GITHUB_PAGES_BASE && !gh.isCustom);
let badRejected = false;
try { normalizeDomain("not a domain"); } catch { badRejected = true; }
check("rejects invalid domain input", badRejected);

console.log("\n--- dry-run and apply roundtrip in temp workspace ---");
const dir = mkdtempSync(join(tmpdir(), "site-domain-"));
try {
  mkdirSync(join(dir, "src/lib"), { recursive: true });
  mkdirSync(join(dir, "public"), { recursive: true });
  writeFileSync(join(dir, "src/lib/site.ts"), readFileSync("src/lib/site.ts", "utf8"));
  writeFileSync(join(dir, "public/robots.txt"), readFileSync("public/robots.txt", "utf8"));
  writeFileSync(join(dir, "index.html"), readFileSync("index.html", "utf8"));
  writeFileSync(join(dir, "train.html"), readFileSync("train.html", "utf8"));

  // Dry run must leave files untouched
  const dry = applyOrPlanDomain(dir, apex, false);
  check("dry-run plans updates + CNAME creation", dry.some((p) => p.file === "public/CNAME" && p.action === "create"));
  check("dry-run writes nothing", !existsSync(join(dir, "public/CNAME")) && readFileSync(join(dir, "src/lib/site.ts"), "utf8").includes(SITE_HOST));

  // Apply custom apex
  applyOrPlanDomain(dir, apex, true);
  check("apply writes public/CNAME", readFileSync(join(dir, "public/CNAME"), "utf8").trim() === "llmscale.app");
  const idx = readFileSync(join(dir, "index.html"), "utf8");
  check("apply updates canonical, OG image, and Umami data-domains",
    idx.includes('href="https://llmscale.app/"') &&
    idx.includes('content="https://llmscale.app/og.png"') &&
    idx.includes('data-domains="llmscale.app"') &&
    !idx.includes("tahircengiz.github.io"));
  const rob = readFileSync(join(dir, "public/robots.txt"), "utf8");
  check("apply updates robots.txt Sitemap", rob.includes("Sitemap: https://llmscale.app/sitemap.xml"));
  const mod = readFileSync(join(dir, "src/lib/site.ts"), "utf8");
  check("apply keeps GitHub Pages in HISTORICAL_HOSTS for analytics continuity",
    mod.includes('SITE_HOST = "llmscale.app"') && mod.includes('"tahircengiz.github.io"'));

  // Revert back to GitHub Pages
  applyOrPlanDomain(dir, gh, true);
  check("revert removes public/CNAME", !existsSync(join(dir, "public/CNAME")));
  const revertedIdx = readFileSync(join(dir, "index.html"), "utf8");
  check("revert restores GitHub Pages canonical and data-domains",
    revertedIdx.includes('href="https://tahircengiz.github.io/LLMScale/"') &&
    revertedIdx.includes('data-domains="tahircengiz.github.io"'));
  check("rewriteSiteModule preserves all historical hosts",
    rewriteSiteModule(mod, sub, ["tahircengiz.github.io", "llmscale.app"]).includes('"llmscale.app"'));
  check("rewriteRobots replaces Sitemap cleanly",
    rewriteRobots("User-agent: *\nAllow: /\n", sub).includes("Sitemap: https://llmscale.delix.dev/sitemap.xml"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log("\n--- an interrupted --apply is finished by running it again ---");
const htmlEntries = readdirSync(".").filter((f) => f.endsWith(".html")).sort();
/** A throwaway copy of every file the cutover touches, parked on `start`. */
function workspace(start: typeof apex): string {
  const ws = mkdtempSync(join(tmpdir(), "site-domain-"));
  for (const f of ["src/lib/site.ts", "public/robots.txt", ...htmlEntries]) cpSync(f, join(ws, f));
  applyOrPlanDomain(ws, start, true);
  return ws;
}
function snapshot(ws: string): string {
  return readdirSync(ws, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .sort()
    .map((p) => `${p.slice(ws.length)}\n${readFileSync(p, "utf8")}`)
    .join("\n");
}
/** Apply `target`, but die on reaching `blocked`: a directory in its place makes the read or write throw. */
function interruptedApply(ws: string, target: typeof apex, blocked: string): boolean {
  const p = join(ws, blocked);
  const had = existsSync(p);
  if (had) renameSync(p, `${p}.held`);
  mkdirSync(p);
  let threw = false;
  try { applyOrPlanDomain(ws, target, true); } catch { threw = true; }
  rmSync(p, { recursive: true });
  if (had) renameSync(`${p}.held`, p);
  return threw;
}
const stops = [htmlEntries[0], "index.html", htmlEntries.at(-1)!, "public/robots.txt", "public/CNAME"];
for (const [label, from, to] of [["apply", gh, apex], ["revert", apex, gh]] as const) {
  const clean = workspace(from);
  applyOrPlanDomain(clean, to, true);
  const expected = snapshot(clean);
  rmSync(clean, { recursive: true, force: true });
  for (const stop of stops) {
    const ws = workspace(from);
    const threw = interruptedApply(ws, to, stop);
    applyOrPlanDomain(ws, to, true);
    check(`${label} stopped at ${stop}: the same command completes it`, threw && snapshot(ws) === expected);
    rmSync(ws, { recursive: true, force: true });
  }
}
{
  const ws = workspace(gh);
  const before = snapshot(ws);
  interruptedApply(ws, apex, "index.html");
  applyOrPlanDomain(ws, gh, true);
  const left = htmlEntries.filter((f) => readFileSync(join(ws, f), "utf8").includes(apex.host));
  check("a half-applied cutover can be reverted instead", left.length === 0 && snapshot(ws).split(apex.host).length === before.split(apex.host).length, left.join(", "));

  // The state the first version of the script left behind: site.ts moved, pages not.
  const sitePath = join(ws, "src/lib/site.ts");
  writeFileSync(sitePath, rewriteSiteModule(readFileSync(sitePath, "utf8"), apex));
  applyOrPlanDomain(ws, apex, true);
  const stale = htmlEntries.filter((f) => readFileSync(join(ws, f), "utf8").includes(GITHUB_PAGES_HOST));
  check("pages left on the old host are found even when site.ts already moved", stale.length === 0, `${stale.length} stale`);

  // A base-only move: the old URL is a prefix of the new one.
  const nested = normalizeDomain(apex.host, "/tool/");
  interruptedApply(ws, nested, "index.html");
  applyOrPlanDomain(ws, nested, true);
  const wrong = htmlEntries.filter((f) => {
    const html = readFileSync(join(ws, f), "utf8");
    return !html.includes(`content="${nested.url}og.png"`) || html.includes("/tool/tool/");
  });
  check("an interrupted base change does not nest the base twice", wrong.length === 0, wrong.join(", "));
  rmSync(ws, { recursive: true, force: true });
}

console.log("\n--- DNS guidance (CLI dry run) ---");
function dryRun(domain: string): string {
  const ws = workspace(gh);
  const out = spawnSync(process.execPath, [resolve("scripts/set-domain.ts"), domain], { cwd: ws, encoding: "utf8" });
  rmSync(ws, { recursive: true, force: true });
  return out.stdout + out.stderr;
}
const nameOf = (out: string) => out.match(/Type: CNAME\s+Name: (\S+)/)?.[1];
check("a one-label subdomain is named by that label", nameOf(dryRun("llmscale.delix.dev")) === "llmscale");
const deep = nameOf(dryRun("a.b.example.com"));
check("a deeper subdomain keeps every label left of the zone", deep === "a.b", deep);
const apexOut = dryRun("llmscale.app");
check("a two-label domain gets apex A records, no warning", apexOut.includes("185.199.108.153") && !apexOut.includes("WARNING"));
for (const d of ["foo.co.uk", "foo.com.tr", "foo.uk.com"]) {
  const out = dryRun(d);
  check(`${d}: warns instead of proposing a CNAME for "foo"`,
    out.includes("WARNING") && nameOf(out) !== "foo" && !out.includes("(custom subdomain)") && out.includes("185.199.108.153"));
}

console.log("\n--- verify-domain accepts what set-domain accepts ---");
// .invalid never resolves (RFC 2606), so no request leaves the machine; the
// parsed URL is on the first line, so a slow resolver may be cut off.
for (const [arg, url] of [
  ["llmscale.invalid", "https://llmscale.invalid/"],
  ["llmscale.invalid/tool", "https://llmscale.invalid/tool/"],
  ["https://llmscale.invalid/", "https://llmscale.invalid/"],
]) {
  const out = spawnSync(process.execPath, ["scripts/verify-domain.ts", arg], { encoding: "utf8", timeout: 10_000 });
  check(`verify-domain ${arg}`, out.stdout.startsWith(`Verifying ${url} `), out.stdout.split("\n")[0] || "no output");
}

console.log("\n--- documented traffic query ---");
const hostFilter = readFileSync("docs/traffic-report.md", "utf8").match(/e\.hostname\s+(?:=|IN)\s*(.+)/i)?.[1] ?? "";
const sqlHosts = [...hostFilter.matchAll(/'([^']+)'/g)].map((m) => m[1]);
check("the SQL covers the GitHub Pages host and the custom domain",
  sqlHosts.includes(GITHUB_PAGES_HOST) && sqlHosts.length >= 2, hostFilter);

console.log(fails ? `\n${fails} FAILURE(S) ❌` : "\nALL PASS ✅");
process.exit(fails ? 1 : 0);
