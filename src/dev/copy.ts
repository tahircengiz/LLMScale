import { translate, type Lang } from "../lib/dict";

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

export function devCopy(lang: Lang): DevCopy {
  const msg = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const sep = msg("colon.sep");
  const themeLbl = msg("theme.label");
  return {
    spotlightPlaceholder: msg("hub.placeholder"),
    spotlightAria: msg("hub.aria"),
    spotlightClear: msg("hub.clear"),
    spotlightTry: msg("hub.try"),
    spotlightResultsAria: msg("hub.resultsAria"),
    spotlightNoMatch: (q) => msg("hub.noMatch", { q }),
    spotlightOpenSizing: msg("hub.openSizing"),
    examples: [
      "Qwen 72B H100",
      msg("hub.ex.qlora"),
      msg("hub.ex.vllm"),
      "H100 vs H200",
      msg("hub.ex.anatomy"),
    ],
    categoriesAria: msg("hub.categoriesAria"),
    openTool: msg("hub.openTool"),
    hubLabel: msg("hub.label"),
    hubTitle: msg("hub.backTitle"),
    preparing: msg("hub.preparing"),
    cycleTheme: msg("hub.cycleTheme"),
    shareLabel: msg("header.shareShort"),
    smartActionGroup: msg("hub.smartGroup"),
    smartGpuCompareDesc: msg("nav.desc.gpucompare"),
    smartGpuCompareChip: msg("nav.gpucompare"),
    smartModelCompareDesc: msg("nav.desc.compare"),
    smartModelCompareChip: msg("nav.compare"),
    appearanceGroup: msg("hub.appearanceGroup"),
    languageGroup: msg("lang.label"),
    actionGroup: msg("hub.actionGroup"),
    themeGlassTitle: `${themeLbl}${sep}${msg("theme.glass")}`,
    themeGlassDesc: msg("hub.themeGlassDesc"),
    themeDarkTitle: `${themeLbl}${sep}${msg("theme.dark")}`,
    themeDarkDesc: msg("hub.themeDarkDesc"),
    themeLightTitle: `${themeLbl}${sep}${msg("theme.light")}`,
    themeLightDesc: msg("hub.themeLightDesc"),
    shareCmdTitle: msg("hub.shareTitle"),
    shareCmdDesc: msg("hub.shareDesc"),
    classicLabel: msg("hub.classic"),
    classicCmdTitle: msg("hub.classicTitle"),
    classicCmdDesc: msg("hub.classicDesc"),
  };
}
