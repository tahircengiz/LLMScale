# Custom Domain & Search Console Migration Runbook

## 1. Verified Domain Availability (checked 2026-12-23 via DNS + RDAP)

| Candidate | Status | Notes |
|---|---|---|
| `llmscale.dev` | **TAKEN** | Registered 2026-03-31 (DNSimple) — do not plan around it |
| `llmscale.com` | **TAKEN** | Parked for resale on Afternic (`ns1/ns2.afternic.com`) |
| **`llmscale.delix.dev`** | **OWNED (Ready Today)** | Under your Cloudflare-managed `delix.dev` zone (`laylah/martin.ns.cloudflare.com`); $0 cost, instant CNAME + DNS TXT GSC verification, first-party same-site with `stats.delix.dev` |
| **`llmscale.app`** | **Likely Available** | Google Registry RDAP 404; enforces HTTPS (HSTS preload), clean standalone product brand |
| **`llm-scale.dev`** | **Likely Available** | Google Registry RDAP 404; standalone `.dev` fallback |

## 2. Single Source of Truth in Codebase

All host/base/canonical settings are centralized via `src/lib/site.ts` and guarded by `scripts/test-invariants.ts` + `scripts/test-site.ts`:

- `src/lib/site.ts` — `SITE_HOST`, `SITE_BASE`, `SITE_URL`, `IS_CUSTOM_DOMAIN`, `HISTORICAL_HOSTS`, `PRODUCTION_HOSTS`
- Wired automatically into: `vite.config.ts`, `scripts/indexnow.ts`, `scripts/report-traffic.ts`, `scripts/test-invariants.ts`, `newsroom/panel.ts`, `newsroom/collect.ts`

## 3. One-Command Cutover Tooling

```bash
# Preview every file change + exact DNS records (writes nothing):
npm run domain:set -- llmscale.delix.dev
# or:
npm run domain:set -- llmscale.app

# Apply atomically across src/lib/site.ts, all 12 .html entries, public/robots.txt, and public/CNAME:
npm run domain:set -- <chosen-domain> --apply

# Validate locally before deploy:
npm run typecheck && npm run test:all && npm run build

# Verify live DNS, HTTPS, root /robots.txt, sitemap, llms-full.txt, IndexNow key & legacy 301:
npm run domain:verify -- https://<chosen-domain>/ --check-legacy-redirect

# Roll back cleanly to GitHub Pages if ever needed:
npm run domain:set -- --revert-github --apply
```

## 4. Cutover Sequence (Zero Downtime, Zero History Loss)

1. **Pre-create DNS (Cloudflare, DNS-only / grey cloud first):**
   - For **`llmscale.delix.dev`**: `CNAME` `llmscale` → `tahircengiz.github.io.` (DNS only)
   - For **`llmscale.app`** (apex): 4× GitHub Pages `A` records (`185.199.108.153`..`111.153`), 4× `AAAA` records (`2606:50c0:8000::153`..`8003::153`), plus `CNAME` `www` → `tahircengiz.github.io.`
2. **Apply repo changes & deploy:**
   - `npm run domain:set -- <chosen-domain> --apply`
   - `npm run typecheck && npm run test:all && npm run build`
   - Commit & push `main`, then `npm run deploy` (`gh-pages`).
3. **Bind GitHub Pages custom domain & HTTPS:**
   - `gh api -X PUT repos/tahircengiz/LLMScale/pages -f cname=<chosen-domain> -F https_enforced=true`
   - GitHub Pages automatically issues **HTTP 301** from `https://tahircengiz.github.io/LLMScale/*` → `https://<chosen-domain>/*`.
4. **Verify live endpoints:**
   - `npm run domain:verify -- https://<chosen-domain>/ --check-legacy-redirect`
5. **Preserve Umami analytics continuity (no data loss):**
   - In Umami (`stats.lab.delix.dev`), update website domain to `<chosen-domain>` while keeping the same `website_id` (`22ee565e-f235-43fe-bd5e-3b693cbf86ca`).
   - On GTR9 (`~/projects/infra-llmscale-report/`): copy updated `src/lib/site.ts` and `scripts/report-traffic.ts`, and change `run.sh` SQL filter from `e.hostname = '${HOST}'` to `e.hostname in ('<chosen-domain>', 'tahircengiz.github.io')`.
6. **Search Engines:**
   - **Google Search Console**: Verify Domain Property via DNS TXT record → Submit `https://<chosen-domain>/sitemap.xml` → Inspect home + 2 key model guides (`/models/qwen3.8-27b.html`, `/models/gemma-4-31b.html`).
   - **Bing Webmaster Tools**: Verify via DNS TXT (or import from GSC) → Submit `https://<chosen-domain>/sitemap.xml`.
   - **IndexNow**: Run `npm run indexnow -- --send`.
7. **External pointers:**
   - Update GitHub repository Homepage URL (`gh repo edit tahircengiz/LLMScale --homepage https://<chosen-domain>/`), `README.md`, `docs/launch-post.md`, and Hugging Face Space links.
