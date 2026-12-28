// Single source of truth for LLMScale's live host, base path and canonical URL.
//
// Everything that needs to know where the site lives reads from here — Vite's
// base path, IndexNow, traffic-report host filtering, Newsroom links and the
// invariant suite. To switch to a custom domain cleanly, run:
//
//   node scripts/set-domain.ts <domain>            # dry-run preview
//   node scripts/set-domain.ts <domain> --apply    # update all files + CNAME
//
// Keep HISTORICAL_HOSTS append-only: multi-month Umami reports spanning a
// domain move still need to keep rows recorded on the previous host.

export const GITHUB_PAGES_HOST: string = "tahircengiz.github.io";
export const GITHUB_PAGES_BASE = "/LLMScale/";

export const SITE_HOST = "llmscale.app";
export const SITE_BASE = "/";
export const SITE_ORIGIN = `https://${SITE_HOST}`;
export const SITE_URL = `${SITE_ORIGIN}${SITE_BASE}`;
export const IS_CUSTOM_DOMAIN = SITE_HOST !== GITHUB_PAGES_HOST;

/** Every host the live site has ever served from (newest + historical). */
export const HISTORICAL_HOSTS: readonly string[] = ["tahircengiz.github.io", "llmscale.app"];
export const PRODUCTION_HOSTS: readonly string[] = [
  SITE_HOST,
  ...HISTORICAL_HOSTS.filter((h) => h !== SITE_HOST),
];
