// Live preflight & post-cutover verifier for LLMScale's domain, SEO endpoints,
// IndexNow key, and GitHub Pages legacy 301 redirect.
//
//   node scripts/verify-domain.ts                                  # check current SITE_URL
//   node scripts/verify-domain.ts https://llmscale.app/ --check-legacy-redirect

import { resolve4, resolve6, resolveCname } from "node:dns/promises";
import { GITHUB_PAGES_BASE, GITHUB_PAGES_HOST, SITE_URL } from "../src/lib/site.ts";
import { INDEXNOW_KEY } from "./indexnow.ts";
import { normalizeDomain } from "./set-domain.ts";

let fails = 0;
let warns = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  — " + detail : ""}`);
  if (!ok) fails++;
}
function warn(label: string, detail = "") {
  console.log(`WARN  ${label}${detail ? "  — " + detail : ""}`);
  warns++;
}

async function fetchStatus(url: string, redirect: RequestRedirect = "follow") {
  const res = await fetch(url, { redirect, signal: AbortSignal.timeout(12_000) });
  const text = redirect === "manual" ? "" : await res.text();
  return { status: res.status, location: res.headers.get("location"), text };
}

const args = process.argv.slice(2);
const checkLegacy = args.includes("--check-legacy-redirect");
const rawUrl = args.find((a) => !a.startsWith("--")) ?? SITE_URL;
// Accept what set-domain.ts accepts: a bare host means its default URL.
const fullUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl
  : rawUrl.includes("/") ? `https://${rawUrl}`
  : normalizeDomain(rawUrl).url;
const site = new URL(fullUrl.endsWith("/") ? fullUrl : `${fullUrl}/`);
const host = site.hostname;
const isCustom = host !== GITHUB_PAGES_HOST;

console.log(`Verifying ${site.href} (${isCustom ? "custom domain" : "GitHub Pages"})\n`);

// 1. DNS
const [a, aaaa, cname] = await Promise.all([
  resolve4(host).catch(() => [] as string[]),
  resolve6(host).catch(() => [] as string[]),
  resolveCname(host).catch(() => [] as string[]),
]);
check("DNS resolves", a.length > 0 || aaaa.length > 0 || cname.length > 0,
  [a.length ? `A=${a.join(",")}` : "", aaaa.length ? `AAAA=${aaaa.length}` : "", cname.length ? `CNAME=${cname.join(",")}` : ""].filter(Boolean).join(" · ") || "no records");

// 2. Home page HTML, canonical, OG image, Umami tracker gate
try {
  const home = await fetchStatus(site.href);
  check("Home page responds HTTP 200", home.status === 200, `HTTP ${home.status}`);
  check("Canonical matches target URL", home.text.includes(`<link rel="canonical" href="${site.href}"`));
  check("Umami tracker gates to target host", home.text.includes(`data-domains="${host}"`));
  check("OG image points to target origin", home.text.includes(`content="${site.href}og.png"`));
  check("FAQPage JSON-LD present", home.text.includes('"@type":"FAQPage"'));
} catch (e) {
  check("Home page reachable over HTTPS", false, String(e));
}

// 3. Root robots.txt (the key SEO reason for a custom domain!)
const rootRobotsUrl = `${site.origin}/robots.txt`;
try {
  const rob = await fetchStatus(rootRobotsUrl);
  if (isCustom) {
    check(`Root ${rootRobotsUrl} responds HTTP 200`, rob.status === 200, `HTTP ${rob.status}`);
    check("Root robots.txt declares Sitemap", rob.text.includes(`Sitemap: ${site.href}sitemap.xml`));
  } else if (rob.status !== 200) {
    warn(`Root ${rootRobotsUrl} is HTTP ${rob.status}`, "expected on github.io subfolder; fixed by custom domain");
  } else {
    check(`Root ${rootRobotsUrl} responds HTTP 200`, true);
  }
} catch (e) {
  check(`Root ${rootRobotsUrl} reachable`, false, String(e));
}

// 4. Sitemap, llms.txt, llms-full.txt, IndexNow key
try {
  const sm = await fetchStatus(`${site.href}sitemap.xml`);
  const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  check("sitemap.xml responds HTTP 200", sm.status === 200, `${locs.length} URLs`);
  check("Every sitemap URL matches target prefix", locs.length > 0 && locs.every((u) => u.startsWith(site.href)),
    locs.find((u) => !u.startsWith(site.href)) ?? "all match");
} catch (e) {
  check("sitemap.xml reachable", false, String(e));
}

for (const file of ["llms.txt", "llms-full.txt", `${INDEXNOW_KEY}.txt`]) {
  try {
    const res = await fetchStatus(`${site.href}${file}`);
    const extra = file.endsWith(".txt") && file.startsWith(INDEXNOW_KEY)
      ? (res.text.trim() === INDEXNOW_KEY ? "key verified" : "KEY MISMATCH")
      : `${res.text.length} bytes`;
    const ok = res.status === 200 && (!file.startsWith(INDEXNOW_KEY) || res.text.trim() === INDEXNOW_KEY);
    check(`${file} live`, ok, `HTTP ${res.status} (${extra})`);
  } catch (e) {
    check(`${file} reachable`, false, String(e));
  }
}

// 5. Legacy GitHub Pages 301 redirect check (post-cutover)
if (checkLegacy && isCustom) {
  const legacyUrl = `https://${GITHUB_PAGES_HOST}${GITHUB_PAGES_BASE}`;
  try {
    const leg = await fetchStatus(legacyUrl, "manual");
    const ok = (leg.status === 301 || leg.status === 308) && (leg.location ?? "").startsWith(site.href);
    check(`Legacy ${legacyUrl} 301-redirects to ${site.href}`, ok, `HTTP ${leg.status} → ${leg.location ?? "(none)"}`);
  } catch (e) {
    check("Legacy redirect check", false, String(e));
  }
}

console.log(fails ? `\n${fails} FAILURE(S), ${warns} warning(s) ❌` : `\nALL CHECKS PASS (${warns} warning(s)) ✅`);
process.exit(fails ? 1 : 0);
