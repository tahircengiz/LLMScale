// Prepares or reverts a custom-domain cutover across the entire repository.
//
//   node scripts/set-domain.ts llmscale.app             # dry-run (default)
//   node scripts/set-domain.ts llmscale.app --apply     # apply changes
//   node scripts/set-domain.ts llmscale.delix.dev       # subdomain dry-run
//   node scripts/set-domain.ts --revert-github --apply  # revert to github.io
//
// Safe by default: nothing is written unless --apply is passed.

import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GITHUB_PAGES_BASE, GITHUB_PAGES_HOST, HISTORICAL_HOSTS } from "../src/lib/site.ts";

export interface DomainTarget {
  host: string;
  base: string;
  url: string;
  isCustom: boolean;
  /** The registered domain, or null when the name alone does not tell. */
  zone: string | null;
  /** True only when `zone` is known and the host sits below it. */
  isSubdomain: boolean;
}

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// Where the registered domain starts takes the Public Suffix List to answer in
// general: foo.co.uk is an apex, foo.delix.io is not. Without it, three or more
// labels are certain only under a long TLD with an ordinary name before it, so
// country codes and short middle labels (uk.com) are reported as unknown.
function registeredDomain(host: string): string | null {
  const labels = host.split(".");
  if (labels.length === 2) return host;
  const [sld, tld] = labels.slice(-2);
  return tld.length > 2 && sld.length > 3 ? `${sld}.${tld}` : null;
}

export function normalizeDomain(raw: string, baseRaw?: string): DomainTarget {
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!DOMAIN_RE.test(cleaned)) {
    throw new Error(`invalid domain "${raw}" — expected a bare hostname like llmscale.app or llmscale.delix.dev`);
  }
  const isCustom = cleaned !== GITHUB_PAGES_HOST;
  const rawBase = baseRaw ?? (isCustom ? "/" : GITHUB_PAGES_BASE);
  const base = "/" + rawBase.replace(/^\/+|\/+$/g, "") + (rawBase.replace(/^\/+|\/+$/g, "") ? "/" : "");
  const zone = registeredDomain(cleaned);
  return {
    host: cleaned,
    base,
    url: `https://${cleaned}${base}`,
    isCustom,
    zone,
    isSubdomain: zone !== null && zone !== cleaned,
  };
}

export function rewriteSiteModule(src: string, target: DomainTarget, existingHistorical: readonly string[] = HISTORICAL_HOSTS): string {
  const history = [...new Set([...existingHistorical, GITHUB_PAGES_HOST, target.host])];
  return src
    .replace(/export const SITE_HOST = "[^"]+";/, `export const SITE_HOST = "${target.host}";`)
    .replace(/export const SITE_BASE = "[^"]+";/, `export const SITE_BASE = "${target.base}";`)
    .replace(
      /export const HISTORICAL_HOSTS: readonly string\[] = \[[^\]]*\];/,
      `export const HISTORICAL_HOSTS: readonly string[] = [${history.map((h) => `"${h}"`).join(", ")}];`
    );
}

export function rewriteRobots(src: string, target: DomainTarget): string {
  const line = `Sitemap: ${target.url}sitemap.xml`;
  if (/^Sitemap:.*$/m.test(src)) return src.replace(/^Sitemap:.*$/m, line);
  return `${src.trimEnd()}\n\n${line}\n`;
}

/**
 * The old address comes from the page's own canonical link, not from site.ts:
 * after an interrupted run the two disagree, and the page is the one that knows
 * what it still says.
 */
export function rewriteHtmlEntry(html: string, fallbackUrl: string, target: DomainTarget): string {
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const oldUrl = canonical?.slice(0, canonical.lastIndexOf("/") + 1) ?? fallbackUrl;
  return html
    .replace(/data-domains="[^"]*"/g, `data-domains="${target.host}"`)
    .replaceAll(oldUrl, target.url);
}

/** Rename into place, so a run killed mid-write never leaves a truncated file. */
function writeWhole(path: string, content: string) {
  writeFileSync(`${path}.tmp`, content, "utf8");
  renameSync(`${path}.tmp`, path);
}

export interface FilePlan {
  file: string;
  action: "update" | "create" | "delete" | "unchanged";
  detail: string;
}

export function applyOrPlanDomain(rootDir: string, target: DomainTarget, apply: boolean): FilePlan[] {
  const plans: FilePlan[] = [];
  const sitePath = join(rootDir, "src/lib/site.ts");
  const siteSrc = readFileSync(sitePath, "utf8");
  const currentHost = siteSrc.match(/export const SITE_HOST = "([^"]+)";/)?.[1];
  const currentBase = siteSrc.match(/export const SITE_BASE = "([^"]+)";/)?.[1];
  if (!currentHost || !currentBase) throw new Error("cannot read SITE_HOST / SITE_BASE from src/lib/site.ts");
  const currentUrl = `https://${currentHost}${currentBase}`;
  const existingHist = [...(siteSrc.match(/HISTORICAL_HOSTS: readonly string\[] = \[([^\]]*)\];/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  const nextSite = rewriteSiteModule(siteSrc, target, existingHist.length ? existingHist : [currentHost]);
  plans.push({
    file: "src/lib/site.ts",
    action: nextSite === siteSrc ? "unchanged" : "update",
    detail: `${currentUrl} → ${target.url}`,
  });

  const entries = readdirSync(rootDir).filter((f) => f.endsWith(".html")).sort();
  for (const entry of entries) {
    const p = join(rootDir, entry);
    const oldHtml = readFileSync(p, "utf8");
    const newHtml = rewriteHtmlEntry(oldHtml, currentUrl, target);
    plans.push({
      file: entry,
      action: newHtml === oldHtml ? "unchanged" : "update",
      detail: newHtml === oldHtml ? "already matches" : `canonical, OG/Twitter, data-domains → ${target.host}`,
    });
    if (apply && newHtml !== oldHtml) writeWhole(p, newHtml);
  }

  const robotsPath = join(rootDir, "public/robots.txt");
  const oldRobots = readFileSync(robotsPath, "utf8");
  const newRobots = rewriteRobots(oldRobots, target);
  plans.push({
    file: "public/robots.txt",
    action: newRobots === oldRobots ? "unchanged" : "update",
    detail: `Sitemap: ${target.url}sitemap.xml`,
  });
  if (apply && newRobots !== oldRobots) writeWhole(robotsPath, newRobots);

  const cnamePath = join(rootDir, "public/CNAME");
  const hasCname = existsSync(cnamePath);
  if (target.isCustom) {
    const nextCname = `${target.host}\n`;
    const oldCname = hasCname ? readFileSync(cnamePath, "utf8") : "";
    plans.push({
      file: "public/CNAME",
      action: !hasCname ? "create" : oldCname === nextCname ? "unchanged" : "update",
      detail: target.host,
    });
    if (apply && oldCname !== nextCname) writeWhole(cnamePath, nextCname);
  } else if (hasCname) {
    plans.push({ file: "public/CNAME", action: "delete", detail: "removed for github.io" });
    if (apply) rmSync(cnamePath);
  }

  // Last on purpose: site.ts names the new host only once everything else does.
  if (apply && nextSite !== siteSrc) writeWhole(sitePath, nextSite);

  return plans;
}

function printApexRecords() {
  for (const ip of ["185.199.108.153", "185.199.109.153", "185.199.110.153", "185.199.111.153"]) {
    console.log(`    A     @     ${ip}`);
  }
  console.log("  AAAA records (recommended):");
  for (const ip6 of ["2606:50c0:8000::153", "2606:50c0:8001::153", "2606:50c0:8002::153", "2606:50c0:8003::153"]) {
    console.log(`    AAAA  @     ${ip6}`);
  }
  console.log(`  CNAME   www   ${GITHUB_PAGES_HOST}.`);
}

function printGuidance(target: DomainTarget) {
  console.log("\n── DNS records required ──────────────────────────────────────────────");
  if (!target.isCustom) {
    console.log("  GitHub Pages default host — remove any custom domain in Repo Settings → Pages.");
  } else if (target.zone === null) {
    console.log(`  WARNING: cannot tell from the name alone whether ${target.host} is a registered domain or a subdomain.`);
    console.log("  Check which domain you registered and follow only the matching case.");
    console.log(`  Case 1: you registered ${target.host} itself. A records (DNS only during initial GitHub TLS issuance):`);
    printApexRecords();
    console.log(`  Case 2: you registered a parent of ${target.host}. One CNAME, no A/AAAA:`);
    console.log(`    CNAME   <labels left of your registered domain>   ${GITHUB_PAGES_HOST}.   (DNS only during TLS setup)`);
  } else if (target.isSubdomain) {
    const sub = target.host.slice(0, -(target.zone.length + 1));
    console.log(`  Type: CNAME   Name: ${sub}   Target: ${GITHUB_PAGES_HOST}.   Proxy: DNS only (grey cloud during TLS setup)`);
  } else {
    console.log(`  Apex (${target.host}) A records (DNS only during initial GitHub TLS issuance):`);
    printApexRecords();
  }
  console.log("\n── Post-apply checklist ──────────────────────────────────────────────");
  console.log("  1. npm run typecheck && npm run test:all && npm run build");
  console.log("  2. git commit && git push origin main && npm run deploy");
  if (target.isCustom) {
    console.log(`  3. GitHub Pages custom domain: gh api -X PUT repos/tahircengiz/LLMScale/pages -f cname=${target.host} -F https_enforced=true`);
    console.log(`  4. Verify live cutover: node scripts/verify-domain.ts ${target.url} --check-legacy-redirect`);
    console.log("  5. Umami (stats.lab.delix.dev): update website domain (keep same website_id to preserve history)");
    console.log(`  6. GTR9 run.sh: allow hostnames ('${target.host}', '${GITHUB_PAGES_HOST}') and sync src/lib/site.ts`);
    console.log(`  7. Google Search Console + Bing Webmaster Tools: verify ${target.host} & submit ${target.url}sitemap.xml`);
    console.log("  8. npm run indexnow -- --send");
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const revert = args.includes("--revert-github");
  const baseIdx = args.indexOf("--base");
  const baseArg = baseIdx >= 0 ? args[baseIdx + 1] : undefined;
  const domainArg = revert
    ? GITHUB_PAGES_HOST
    : args.find((a, i) => !a.startsWith("--") && (baseIdx < 0 || i !== baseIdx + 1));

  if (!domainArg) {
    console.error("usage: node scripts/set-domain.ts <domain> [--base /] [--apply]");
    console.error("       node scripts/set-domain.ts --revert-github [--apply]");
    process.exit(1);
  }

  const target = normalizeDomain(domainArg, revert ? GITHUB_PAGES_BASE : baseArg);
  const plans = applyOrPlanDomain(process.cwd(), target, apply);
  const changed = plans.filter((p) => p.action !== "unchanged");

  console.log(`${apply ? "APPLIED" : "DRY RUN"}  target: ${target.url} (${target.isCustom ? (target.zone === null ? "custom domain, apex or subdomain unknown" : target.isSubdomain ? "custom subdomain" : "custom apex") : "GitHub Pages"})`);
  for (const p of plans) {
    console.log(`  [${p.action.padEnd(9)}] ${p.file.padEnd(20)} ${p.detail}`);
  }
  console.log(`\n${changed.length} file(s) ${apply ? "modified" : "would change"}.${apply ? "" : " Re-run with --apply to write."}`);
  printGuidance(target);
}
