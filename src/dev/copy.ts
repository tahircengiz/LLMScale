import { DEFAULT_LANG, type Lang } from "../lib/langs";

export interface DevCopy {
  spotlightPlaceholder: string;
  spotlightAria: string;
  spotlightClear: string;
  spotlightTry: string;
  spotlightResultsAria: string;
  spotlightNoMatch: (q: string) => string;
  spotlightOpenSizing: string;
  examples: string[];
  categoriesAria: string;
  openTool: string;
  hubLabel: string;
  hubTitle: string;
  preparing: string;
  cycleTheme: string;
  shareLabel: string;
  smartActionGroup: string;
  smartGpuCompareDesc: string;
  smartGpuCompareChip: string;
  smartModelCompareDesc: string;
  smartModelCompareChip: string;
  appearanceGroup: string;
  languageGroup: string;
  actionGroup: string;
  themeGlassTitle: string;
  themeGlassDesc: string;
  themeDarkTitle: string;
  themeDarkDesc: string;
  themeLightTitle: string;
  themeLightDesc: string;
  shareCmdTitle: string;
  shareCmdDesc: string;
  classicLabel: string;
  classicCmdTitle: string;
  classicCmdDesc: string;
}

const EN_COPY: DevCopy = {
  spotlightPlaceholder: "What do you want to do? Type a model, GPU, or task...",
  spotlightAria: "What would you like to do?",
  spotlightClear: "Clear",
  spotlightTry: "Try:",
  spotlightResultsAria: "Suggested destinations",
  spotlightNoMatch: (q) => `No direct tool match for "${q}" — open it directly in the VRAM calculator.`,
  spotlightOpenSizing: "Open in Sizing →",
  examples: ["Qwen 72B H100", "QLoRA fine-tune", "vLLM flags", "H100 vs H200", "DeepSeek anatomy"],
  categoriesAria: "Main categories",
  openTool: "Open Tool →",
  hubLabel: "Hub",
  hubTitle: "Back to hub (Esc)",
  preparing: "Preparing instrument...",
  cycleTheme: "Cycle theme",
  shareLabel: "Share",
  smartActionGroup: "Smart Action",
  smartGpuCompareDesc: "Side-by-side GPU specs, VRAM & TFLOPS comparison",
  smartGpuCompareChip: "GPU Compare",
  smartModelCompareDesc: "Side-by-side VRAM, KV cache & architecture comparison",
  smartModelCompareChip: "Compare Models",
  appearanceGroup: "Appearance",
  languageGroup: "Language",
  actionGroup: "Action",
  themeGlassTitle: "Theme: Liquid Glass",
  themeGlassDesc: "Switch to refractive Liquid Glass",
  themeDarkTitle: "Theme: Dark Glass",
  themeDarkDesc: "Switch to obsidian Kobalt dark glass",
  themeLightTitle: "Theme: Light",
  themeLightDesc: "Switch to crisp light theme",
  shareCmdTitle: "Copy Share Link",
  shareCmdDesc: "Copy current view and state URL",
  classicLabel: "Classic UI",
  classicCmdTitle: "Switch to Classic UI",
  classicCmdDesc: "Return to the default classic LLMScale interface",
};

const TR_COPY: DevCopy = {
  spotlightPlaceholder: "Ne yapmak istiyorsun? Model, GPU veya işlem yaz...",
  spotlightAria: "Ne yapmak istiyorsun?",
  spotlightClear: "Temizle",
  spotlightTry: "Örnek:",
  spotlightResultsAria: "Önerilen menüler",
  spotlightNoMatch: (q) => `"${q}" için doğrudan menü eşleşmesi yok — Hugging Face modeli olarak VRAM hesaplayıcıda açabilirsin.`,
  spotlightOpenSizing: "Hesaplayıcıda Aç →",
  examples: ["Qwen 72B H100", "QLoRA fine-tune", "vLLM komutu", "H100 vs H200", "DeepSeek anatomi"],
  categoriesAria: "Ana kategoriler",
  openTool: "Aracı Aç →",
  hubLabel: "Merkez",
  hubTitle: "Merkeze dön (Esc)",
  preparing: "Enstrüman hazırlanıyor...",
  cycleTheme: "Temayı değiştir",
  shareLabel: "Paylaş",
  smartActionGroup: "Önerilen Aksiyon",
  smartGpuCompareDesc: "GPU teknik özellik, VRAM ve TFLOPS karşılaştırması",
  smartGpuCompareChip: "GPU Kıyasla",
  smartModelCompareDesc: "İki modelin VRAM, KV cache ve mimari kıyası",
  smartModelCompareChip: "Model Kıyasla",
  appearanceGroup: "Görünüm",
  languageGroup: "Dil",
  actionGroup: "Aksiyon",
  themeGlassTitle: "Tema: Liquid Glass",
  themeGlassDesc: "Kırılımlı cam yüzeyine geç",
  themeDarkTitle: "Tema: Dark Glass",
  themeDarkDesc: "Koyu füme Kobalt cam temasına geç",
  themeLightTitle: "Tema: Light",
  themeLightDesc: "Aydınlık porselen temaya geç",
  shareCmdTitle: "Bağlantıyı Kopyala",
  shareCmdDesc: "Mevcut durumu paylaşılabilir adres olarak kopyala",
  classicLabel: "Klasik",
  classicCmdTitle: "Klasik Görünüme Dön",
  classicCmdDesc: "Varsayılan klasik LLMScale arayüzüne geç",
};

const DEV_COPY: Partial<Record<Lang, DevCopy>> = {
  en: EN_COPY,
  tr: TR_COPY,
};

export function devCopy(lang: Lang): DevCopy {
  return DEV_COPY[lang] ?? DEV_COPY[DEFAULT_LANG]!;
}
