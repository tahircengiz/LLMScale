// Tells IndexNow's search engines (Bing, Yandex, Naver, Seznam…; not Google) which
// pages the live site has.
//
//   node scripts/indexnow.ts          lists what would be sent, sends nothing
//   node scripts/indexnow.ts --send   sends it
//
// Run after a deploy. A crawler reads robots.txt only at the root of a host, and
// this site lives in a folder of github.io, so nothing announces sitemap.xml to
// engines that were not given it by hand.
//
// The key is public by design: the engine fetches the key file to see that whoever
// submits also controls the site. Kept in the site's folder, it covers the URLs
// under that folder and no others (https://www.indexnow.org/documentation, option 2).

import { SITE_URL } from "../src/lib/site.ts";

export const SITE = SITE_URL;
export const INDEXNOW_KEY = "4b648d39cb39cc439c70c6686ef33161";
const KEY_URL = `${SITE}${INDEXNOW_KEY}.txt`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10_000;

async function text(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

if (import.meta.main) {
  const urlList = [...(await text(`${SITE}sitemap.xml`)).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (!urlList.length || urlList.length > MAX_URLS) throw new Error(`${urlList.length} URLs: expected 1 to ${MAX_URLS}`);
  const stray = urlList.find((u) => !u.startsWith(SITE));
  if (stray) throw new Error(`${stray} is outside ${SITE}, which the key does not cover`);
  console.log(`${urlList.length} URLs in the live sitemap`);

  if (!process.argv.includes("--send")) {
    console.log("Nothing sent; run with --send to submit them.");
  } else {
    if ((await text(KEY_URL)).trim() !== INDEXNOW_KEY) throw new Error(`${KEY_URL} does not hold the key`);
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW_KEY, keyLocation: KEY_URL, urlList }),
    });
    // 200: accepted; 202: accepted, the key is still being checked.
    if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow: HTTP ${res.status} ${await res.text()}`);
    console.log(`Sent: HTTP ${res.status}`);
  }
}
