// The <head> tags and structured data every page of the site shares, for the app
// pages (prerender.ts) and the static ones (shell.ts, genPages.ts).

/** public/og.png, the card every page is shared with: its size, and its text for
 *  someone who cannot see it. */
export const OG_IMAGE = {
  width: 1200,
  height: 630,
  alt: "LLMScale: how much VRAM does your LLM actually need? Weights, KV cache and context, measured against the GPU you have.",
};

export const OG_IMAGE_TAGS = [
  `<meta property="og:image:width" content="${OG_IMAGE.width}">`,
  `<meta property="og:image:height" content="${OG_IMAGE.height}">`,
  `<meta property="og:image:alt" content="${OG_IMAGE.alt}">`,
  `<meta name="twitter:image:alt" content="${OG_IMAGE.alt}">`,
];

/** Beside favicon.svg, for what does not draw an SVG icon: some crawlers and older
 *  browsers (.ico) and an iPhone's home screen. `sizes` keeps Chrome on the SVG. */
export const iconTags = (base: string) => [
  `<link rel="icon" href="${base}favicon.ico" sizes="32x32">`,
  `<link rel="apple-touch-icon" href="${base}apple-touch-icon.png">`,
];

/** The site itself. Its address is the domain's root in every language: Google
 *  reads a site's name from the root home page only
 *  (developers.google.com/search/docs/appearance/site-names). */
export const webSite = (root: string) => ({ "@type": "WebSite", name: "LLMScale", url: root });
