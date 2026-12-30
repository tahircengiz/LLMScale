// The Claude artifact build (docs/explore-artifact.md): explore/index.html and
// its one script and stylesheet into dist-explore/, published with publish_files.
// `npm run build:explore`; the site's own build (vite.config.ts) is untouched.
import { defineConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const SITE = "https://tahircengiz.github.io/LLMScale/";

// The page is English only: every other dictionary src/lib/dict.ts can load
// becomes an empty module, so the artifact carries one language.
function englishOnly(): Plugin {
  const other = /\/src\/locales\/(?!en\.ts$)[a-z]{2}\.ts$/;
  return {
    name: "explore-english-only",
    enforce: "pre",
    load(id) {
      return other.test(id) ? "export default {};" : null;
    },
  };
}

// The site's stylesheet keeps src/explore/ out of the site's classes; here the
// same line points Tailwind at src/, since this build's root is explore/.
const SITE_SKIPS_EXPLORE = '@source not "./explore";';
function exploreStyles(): Plugin {
  return {
    name: "explore-styles",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/src/index.css")) return null;
      if (!code.includes(SITE_SKIPS_EXPLORE)) throw new Error(`src/index.css lost ${SITE_SKIPS_EXPLORE}: the artifact would lose its styles`);
      return code.replace(SITE_SKIPS_EXPLORE, '@source "./";');
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL("./explore", import.meta.url)),
  // Assets by relative path: the artifact serves its files beside index.html.
  base: "./",
  publicDir: false,
  define: {
    // Links the shared components build from the base (GpuFit's vLLM link, the
    // GPU pages) open the live site: the artifact has no such pages.
    "import.meta.env.BASE_URL": JSON.stringify(SITE),
    __HAS_FEED__: "false",
  },
  plugins: [englishOnly(), exploreStyles(), react(), tailwindcss()],
  build: {
    outDir: fileURLToPath(new URL("./dist-explore", import.meta.url)),
    emptyOutDir: true,
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
