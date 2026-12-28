// The <head> tags and structured data every page of the site shares, for the app
// pages (prerender.ts) and the static ones (shell.ts, genPages.ts, feedRender.ts).

import type { Lang } from "../src/lib/langs.ts";

/** Canonical external profiles linking llmscale.app, GitHub and Hugging Face Space
 *  into a single brand entity for search engines and AI systems. */
export const SITE_SAME_AS = [
  "https://github.com/tahircengiz/LLMScale",
  "https://huggingface.co/spaces/tacengiz/llmscale-vram-calculator",
] as const;

export const AUTHOR_SAME_AS = [
  "https://github.com/tahircengiz",
  "https://tr.linkedin.com/in/tahircengiz",
] as const;

export const AUTHOR = {
  "@type": "Person",
  name: "Tahir Ali Cengiz",
  url: "https://github.com/tahircengiz",
  sameAs: [...AUTHOR_SAME_AS],
};

/** Localized alt text for public/og.png, the default social preview card. */
export const OG_IMAGE_ALT: Record<Lang, string> = {
  en: "LLMScale: how much VRAM does your LLM actually need? Weights, KV cache and context, measured against the GPU you have.",
  tr: "LLMScale: LLM'iniz gerçekte ne kadar VRAM ister? Ağırlıklar, KV cache ve context, elinizdeki GPU'ya karşı hesaplanır.",
  zh: "LLMScale：你的 LLM 实际需要多少显存？按权重、KV 缓存与上下文，对照你的 GPU 精确测算。",
  hi: "LLMScale: आपके LLM को वास्तव में कितनी VRAM चाहिए? वेट्स, KV कैश और कॉन्टेक्स्ट, आपके GPU के अनुसार मापा गया।",
  es: "LLMScale: ¿cuánta VRAM necesita realmente tu LLM? Pesos, caché KV y contexto, medidos frente a tu GPU.",
  fr: "LLMScale : combien de VRAM faut-il vraiment à votre LLM ? Poids, cache KV et contexte, mesurés face à votre GPU.",
  pt: "LLMScale: quanta VRAM seu LLM realmente precisa? Pesos, cache KV e contexto, medidos em relação à sua GPU.",
  id: "LLMScale: berapa VRAM yang benar-benar dibutuhkan LLM Anda? Bobot, KV cache, dan konteks, diukur terhadap GPU Anda.",
  bn: "LLMScale: আপনার LLM-এর আসলে কতটা VRAM দরকার? ওয়েট, KV ক্যাশ ও কনটেক্সট, আপনার GPU-এর বিপরীতে হিসাব করা।",
  ru: "LLMScale: сколько VRAM на самом деле нужно вашей LLM? Веса, KV-кэш и контекст в сравнении с вашей GPU.",
  de: "LLMScale: Wie viel VRAM braucht Ihr LLM wirklich? Gewichte, KV-Cache und Kontext, gemessen an Ihrer GPU.",
  ja: "LLMScale：LLM に本当に必要な VRAM は？重み・KV キャッシュ・コンテキストを手元の GPU と照らし合わせて試算。",
};

/** public/og.png, the card every page is shared with: its size, and its text for
 *  someone who cannot see it. */
export const OG_IMAGE = {
  width: 1200,
  height: 630,
  alt: OG_IMAGE_ALT.en,
};

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export const ogImageTags = (lang: Lang = "en") => {
  const alt = escAttr(OG_IMAGE_ALT[lang]);
  return [
    `<meta property="og:image:width" content="${OG_IMAGE.width}">`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}">`,
    `<meta property="og:image:alt" content="${alt}">`,
    `<meta name="twitter:image:alt" content="${alt}">`,
  ];
};

export const OG_IMAGE_TAGS = ogImageTags("en");

/** Beside favicon.svg, for what does not draw an SVG icon: some crawlers and older
 *  browsers (.ico) and an iPhone's home screen. `sizes` keeps Chrome on the SVG. */
export const iconTags = (base: string) => [
  `<link rel="icon" href="${base}favicon.ico" sizes="32x32">`,
  `<link rel="apple-touch-icon" href="${base}apple-touch-icon.png">`,
];

/** The site itself. Its address is the domain's root in every language: Google
 *  reads a site's name from the root home page only
 *  (developers.google.com/search/docs/appearance/site-names). */
export const webSite = (root: string, { withSameAs = false } = {}) => ({
  "@type": "WebSite",
  name: "LLMScale",
  url: root,
  ...(withSameAs ? { sameAs: [...SITE_SAME_AS] } : {}),
});

/** The publisher for TechArticle and BlogPosting structured data. Logo uses the
 *  180×180 raster PNG (Google requires raster >=112px, not SVG). */
export const publisher = (root: string) => ({
  "@type": "Organization",
  name: "LLMScale",
  url: root,
  sameAs: [...SITE_SAME_AS],
  logo: { "@type": "ImageObject", url: `${root}apple-touch-icon.png`, width: 180, height: 180 },
});

/** Default ImageObject referencing public/og.png for articles without a custom image. */
export const defaultImage = (root: string) => ({
  "@type": "ImageObject",
  url: `${root}og.png`,
  width: OG_IMAGE.width,
  height: OG_IMAGE.height,
});
