# Custom Domain Migration Plan (e.g. `llmscale.dev`)

## Why Migrate Off `tahircengiz.github.io/LLMScale/`

The December 2026 Umami traffic audit revealed why Bing/DuckDuckGo/ChatGPT send engaged visitors while **Google organic human traffic is near zero**:

1. **Root `robots.txt` is 404:** Crawlers only fetch `https://<host>/robots.txt`. Under a GitHub Pages project subfolder (`/LLMScale/`), `public/robots.txt` is published at `/LLMScale/robots.txt` and ignored by Googlebot, so `Sitemap:` is never auto-discovered.
2. **Brand & Domain Trust:** Top-ranking competitors for `"LLM VRAM calculator"` use dedicated domains (`llmvramcalculator.com`, `willitrunai.com`, `llmconfigurator.com`), whereas a personal `github.io` project folder starts with zero domain authority and no clean root URL.
3. **Clean URLs & Shared Links:** Shorter shareable URLs (`https://llmscale.dev/?m=...`) improve click-through rates on HN, Reddit, Hugging Face, and Teams/Slack.

---

## Pre-Migration Checklist

- [ ] Register domain (recommended: `llmscale.dev` or `llmscale.com`; avoid `.io` if cost matters — `.dev` enforces HTTPS via HSTS preload, which matches GitHub Pages HTTPS).
- [ ] Verify the domain in **Google Search Console** (Domain property via DNS TXT record) AND **Bing Webmaster Tools**.
- [ ] Decide DNS host (Cloudflare DNS-only / grey-cloud is recommended for GitHub Pages APEX + `www`, or proxied if Cloudflare Page Rules / Analytics are desired — note GitHub Pages TLS issuance requires DNS-only during initial cert provisioning).

---

## DNS & GitHub Pages Configuration

1. **DNS records** (for apex `llmscale.dev`):
   - `A` records pointing to GitHub Pages IPs:
     - `185.199.108.153`
     - `185.199.109.153`
     - `185.199.110.153`
     - `185.199.111.153`
   - `AAAA` records (optional, recommended):
     - `2606:50c0:8000::153` .. `2606:50c0:8003::153`
   - `CNAME` for `www` → `tahircengiz.github.io.`
2. **GitHub repository settings**:
   - Add `public/CNAME` containing a single line: `llmscale.dev`
   - In GitHub → Settings → Pages → Custom domain: set `llmscale.dev` and enable **Enforce HTTPS**.
   - GitHub Pages automatically issues **HTTP 301 redirects** from `https://tahircengiz.github.io/LLMScale/*` → `https://llmscale.dev/*` once the custom domain is configured on the repository!

---

## Repository Changes Required (Exact File List)

Every place in the codebase that currently hardcodes `tahircengiz.github.io` or `/LLMScale/` (verified against `scripts/test-invariants.ts`):

1. **`public/CNAME`** (new file):
   ```
   llmscale.dev
   ```
2. **`vite.config.ts`**:
   - Change `base` from `"/LLMScale/"` to `"/"`.
3. **All 12 root `.html` entries** (`index.html`, `anatomy.html`, `compare.html`, `config.html`, `decode.html`, `fit.html`, `gpu-compare.html`, `learn.html`, `plan.html`, `serving.html`, `train.html`, `vllm.html`):
   - Update `data-domains="tahircengiz.github.io"` → `data-domains="llmscale.dev"` on the Umami `<script>` tag.
   - Update `<link rel="canonical">`, `og:url`, `og:image`, `twitter:image`, and `index.html` JSON-LD `url` from `https://tahircengiz.github.io/LLMScale/...` → `https://llmscale.dev/...`.
4. **`public/robots.txt`**:
   - Update `Sitemap: https://llmscale.dev/sitemap.xml` (now served at root `/robots.txt`!).
5. **`scripts/indexnow.ts`**:
   - Update `export const SITE = "https://llmscale.dev/";`
6. **`scripts/test-invariants.ts`**:
   - Update `const TRACKER_HOST = "llmscale.dev";`
7. **`scripts/report-traffic.ts` & `docs/traffic-report.md`**:
   - Update `PRODUCTION_HOST` to accept both the historical host and new host (e.g. `const PRODUCTION_HOSTS = new Set(["llmscale.dev", "tahircengiz.github.io"]);`) so multi-month reports spanning the migration never drop pre-migration rows!
8. **Homelab Umami & Weekly Report (`dell5520` + `gtr9`)**:
   - In Umami (`stats.lab.delix.dev`), update the website's `domain` to `llmscale.dev` (same `website_id`: `22ee565e-f235-43fe-bd5e-3b693cbf86ca`, so full history is preserved!).
   - In `gtr9:~/projects/infra-llmscale-report/run.sh`, update the SQL filter to `e.hostname in ('llmscale.dev', 'tahircengiz.github.io')` and add `s.screen, s.os, s.browser, s.language` to the `SELECT` so the upgraded bot filter works on the weekly digest.
9. **External pointers**:
   - Update GitHub repository "Website" field, `README.md`, `docs/launch-post.md`, and Hugging Face Space links to `https://llmscale.dev/`.

---

## Post-Migration Verification

1. Run `npm run typecheck && npm run test:all && npm run build`.
2. Deploy to `gh-pages` and verify:
   - `curl -I https://tahircengiz.github.io/LLMScale/` returns `301` → `https://llmscale.dev/`.
   - `curl -s https://llmscale.dev/robots.txt` returns `200` with `Sitemap: https://llmscale.dev/sitemap.xml`.
   - `curl -s https://llmscale.dev/sitemap.xml | head` lists `https://llmscale.dev/...` URLs.
   - Open `https://llmscale.dev/` in a browser and confirm `POST https://stats.delix.dev/u/e` fires `200`.
3. Submit `https://llmscale.dev/sitemap.xml` in **Google Search Console** and **Bing Webmaster Tools**.
4. Run `npm run indexnow -- --send` to push all URLs immediately to IndexNow.
