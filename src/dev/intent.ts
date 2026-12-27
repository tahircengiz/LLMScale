import { GPUS, type Gpu } from "../lib/gpus";
import { KNOWN_MODELS, type KnownModel } from "../lib/models";
import { ENABLED_LANGS, LANG_META, type Lang } from "../lib/langs";
import type { Theme } from "../lib/theme";
import { ALL_BRANCHES, pickText, type DevTarget, type ToolPageId } from "./catalog";
import { devCopy } from "./copy";

export type SpotlightAction =
  | {
      id: string;
      kind: "navigate";
      title: string;
      subtitle: string;
      group: string;
      chips: string[];
      target: DevTarget;
      score: number;
    }
  | {
      id: string;
      kind: "command";
      title: string;
      subtitle: string;
      group: string;
      chips: string[];
      command: { type: "theme"; value: Theme } | { type: "lang"; value: Lang } | { type: "share" } | { type: "classic" };
      score: number;
    };

/** Normalize Latin/Turkish diacritics (while keeping CJK, Cyrillic, Devanagari, Bengali intact). */
function norm(s: string): string {
  return s
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_/.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectPrecision(q: string): "fp8" | "bf16" | "int4" | "int8" | undefined {
  if (/\bfp8\b/.test(q)) return "fp8";
  if (/\b(int4|4bit|4 bit|awq|gptq|q4|nf4)\b/.test(q)) return "int4";
  if (/\b(int8|8bit|8 bit)\b/.test(q)) return "int8";
  if (/\b(bf16|fp16|16bit|16 bit)\b/.test(q)) return "bf16";
  return undefined;
}

function detectTrainMode(q: string): "qlora" | "lora" | "full" | undefined {
  if (/\bqlora\b/.test(q)) return "qlora";
  if (/\blora\b/.test(q)) return "lora";
  if (/\b(full|zero|tam)\b/.test(q)) return "full";
  return undefined;
}

function matchModels(raw: string, qNorm: string): { models: KnownModel[]; distinct: boolean } {
  const tokens = qNorm.split(" ").filter((t) => t.length >= 2);
  if (!tokens.length) return { models: [], distinct: false };
  const scored = KNOWN_MODELS.map((m) => {
    const hay = norm(`${m.displayName} ${m.id} ${m.hfId} ${m.family}`);
    const matched = new Set<string>();
    let score = 0;
    if (raw.toLowerCase().includes(m.hfId.toLowerCase())) {
      score += 20;
      matched.add(m.hfId.toLowerCase());
    }
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        matched.add(tok);
        score += /^\d+b$|^v\d|^r1$|qwen|llama|deepseek|gemma|mistral|mixtral|gpt/.test(tok) ? 6 : 2;
      }
    }
    return { m, score, matched };
  })
    .filter((x) => x.score >= 6)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return { models: [], distinct: false };
  const first = scored[0];
  // A second model only counts as distinct if it matches a token the first model did not
  const second = scored.find((x) => x.m.id !== first.m.id && [...x.matched].some((t) => !first.matched.has(t)));
  return second ? { models: [first.m, second.m], distinct: true } : { models: [first.m], distinct: false };
}

function matchGpus(qNorm: string): { gpus: Gpu[]; distinct: boolean } {
  const tokens = qNorm.split(" ").filter((t) => t.length >= 2);
  if (!tokens.length) return { gpus: [], distinct: false };
  const scored = GPUS.map((g) => {
    const hay = norm(`${g.name} ${g.id} ${g.vendor}`);
    const matched = new Set<string>();
    let score = 0;
    for (const tok of tokens) {
      if (tok === "gpu" || tok === "gb" || tok === "nvidia" || tok === "amd") continue;
      if (new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay)) {
        matched.add(tok);
        score += /^(h100|h200|b200|b300|a100|l40s|l4|t4|v100|4090|5090|3090|mi300x|mi325x|mi355x|m4|m3|m2|a6000|rtx)/.test(tok)
          ? 8
          : 3;
      }
    }
    return { g, score, matched };
  })
    .filter((x) => x.score >= 8)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return { gpus: [], distinct: false };
  const out: Gpu[] = [scored[0].g];
  const covered = new Set<string>(scored[0].matched);
  for (const x of scored.slice(1)) {
    const bringsNew = [...x.matched].some((t) => !covered.has(t));
    if (bringsNew && !out.some((o) => o.id === x.g.id)) {
      out.push(x.g);
      x.matched.forEach((t) => covered.add(t));
    }
    if (out.length >= 3) break;
  }
  return { gpus: out, distinct: out.length >= 2 };
}

function extractRawHfId(raw: string): string | undefined {
  const m = raw.trim().match(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]{2,})\b/);
  return m?.[1];
}

function queryForTool(
  page: ToolPageId,
  modelHfId: string | undefined,
  gpus: Gpu[],
  precision: string | undefined,
  trainMode: string | undefined
): string | undefined {
  const p = new URLSearchParams();
  if (page === "sizing") {
    if (modelHfId) p.set("m", modelHfId);
    if (precision) p.set("wd", precision);
    if (gpus[0]) p.set("g", gpus[0].id);
  } else if (page === "train") {
    if (modelHfId) p.set("m", modelHfId);
    if (trainMode) p.set("mode", trainMode);
    if (gpus[0]) p.set("gpu", gpus[0].id);
  } else if (page === "vllm" || page === "plan") {
    if (modelHfId) p.set("m", modelHfId);
    if (gpus[0]) p.set("gpu", gpus[0].id);
    if (page === "plan" && precision) p.set("wd", precision);
  } else if (page === "gpucompare") {
    if (gpus.length) p.set("g", gpus.map((g) => g.id).join(","));
  } else if (page === "anatomy" || page === "config" || page === "serving" || page === "fit" || page === "compare") {
    if (modelHfId) p.set("m", modelHfId);
  }
  const s = p.toString();
  return s || undefined;
}

/** Client-side bilingual Spotlight intent resolver using live KNOWN_MODELS & GPUS. */
export function resolveSpotlight(rawQuery: string, lang: Lang): SpotlightAction[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const qNorm = norm(trimmed);
  const copy = devCopy(lang);
  const tokens = qNorm.split(" ").filter(Boolean);
  const { models, distinct: distinctModels } = matchModels(trimmed, qNorm);
  const rawHf = extractRawHfId(trimmed);
  const matchedHfId = models[0]?.hfId ?? rawHf;
  const matchedModelLabel = models[0]?.displayName ?? rawHf;
  const { gpus, distinct: distinctGpus } = matchGpus(qNorm);
  const precision = detectPrecision(qNorm);
  const trainMode = detectTrainMode(qNorm);
  const wantsCompare = /\b(vs|karsilastir|kiyas|compare|fark)\b/.test(qNorm);
  const results: SpotlightAction[] = [];

  // 1. Direct GPU vs GPU comparison when 2+ distinct GPUs or explicit compare + GPU
  if (distinctGpus || (gpus.length === 1 && wantsCompare)) {
    const gpuIds = gpus.length >= 2 ? gpus : [gpus[0], GPUS.find((g) => g.id !== gpus[0].id && g.id === "h200-141") ?? GPUS[0]];
    results.push({
      id: "smart-gpu-compare",
      kind: "navigate",
      title: `${gpuIds.map((g) => g.name).join(" vs ")}`,
      subtitle: copy.smartGpuCompareDesc,
      group: copy.smartActionGroup,
      chips: [copy.smartGpuCompareChip],
      target: { kind: "tool", page: "gpucompare", query: `g=${gpuIds.map((g) => g.id).join(",")}` },
      score: 120,
    });
  }

  // 2. Direct Model vs Model comparison when 2 distinct models are detected
  if (distinctModels && models.length >= 2) {
    results.push({
      id: "smart-model-compare",
      kind: "navigate",
      title: `${models[0].displayName} vs ${models[1].displayName}`,
      subtitle: copy.smartModelCompareDesc,
      group: copy.smartActionGroup,
      chips: [copy.smartModelCompareChip],
      target: { kind: "tool", page: "compare", query: `m=${encodeURIComponent(models[0].hfId)},${encodeURIComponent(models[1].hfId)}` },
      score: 118,
    });
  }

  // 3. Score all 11 tools + Learn + Guides with entity context injection
  for (const { pillar, branch } of ALL_BRANCHES) {
    const titleStr = norm(pickText(branch.title, lang));
    const descStr = norm(pickText(branch.desc, lang));
    const pillarStr = norm(pickText(pillar.title, lang));
    const kwNorm = branch.keywords.map(norm);

    let score = 0;
    if (qNorm.length >= 2 && (titleStr.includes(qNorm) || pillarStr.includes(qNorm))) score += 14;
    for (const tok of tokens) {
      if (tok.length < 2) continue;
      if (titleStr.includes(tok)) score += 12;
      if (kwNorm.some((k) => k === tok)) score += 14;
      else if (kwNorm.some((k) => k.includes(tok) || (tok.length >= 4 && tok.includes(k)))) score += 7;
      if (descStr.includes(tok)) score += 3;
    }

    // Boost relevant tools when user typed a model or GPU name (e.g. "Qwen 72B H100")
    if (matchedHfId && branch.navKey) {
      if (branch.navKey === "sizing") score += 22;
      else if (branch.navKey === "vllm" || branch.navKey === "anatomy" || branch.navKey === "train" || branch.navKey === "serving") score += 11;
      else if (branch.navKey === "plan" || branch.navKey === "config") score += 8;
    }
    if (gpus.length && branch.navKey) {
      if (branch.navKey === "sizing") score += 16;
      else if (branch.navKey === "vllm" || branch.navKey === "plan" || branch.navKey === "gpucompare") score += 10;
    }
    if (trainMode && branch.navKey === "train") score += 30;
    if (precision && branch.navKey === "sizing") score += 10;

    if (score > 0) {
      const chips: string[] = [];
      if (matchedModelLabel && branch.navKey && branch.navKey !== "gpucompare" && branch.navKey !== "decode" && branch.navKey !== "learn") {
        chips.push(matchedModelLabel);
      }
      if (gpus[0] && (branch.navKey === "sizing" || branch.navKey === "vllm" || branch.navKey === "plan" || branch.navKey === "train" || branch.navKey === "gpucompare")) {
        chips.push(gpus[0].name);
      }
      if (precision && (branch.navKey === "sizing" || branch.navKey === "plan")) {
        chips.push(precision.toUpperCase());
      }
      if (trainMode && branch.navKey === "train") {
        chips.push(trainMode.toUpperCase());
      }

      const target: DevTarget =
        branch.target.kind === "tool"
          ? {
              kind: "tool",
              page: branch.target.page,
              query: queryForTool(branch.target.page, matchedHfId, gpus, precision, trainMode),
            }
          : branch.target;

      results.push({
        id: `branch-${branch.id}`,
        kind: "navigate",
        title: pickText(branch.title, lang),
        subtitle: pickText(branch.desc, lang),
        group: pickText(pillar.title, lang),
        chips,
        target,
        score,
      });
    }
  }

  // 4. System commands (theme, language, share) so there's zero need for a top bar
  const sysCommands: { match: RegExp; action: SpotlightAction }[] = [
    {
      match: /\b(glass|cam|liquid|glas|verre|vidro)\b/,
      action: {
        id: "cmd-theme-glass",
        kind: "command",
        title: copy.themeGlassTitle,
        subtitle: copy.themeGlassDesc,
        group: copy.appearanceGroup,
        chips: ["Glass"],
        command: { type: "theme", value: "glass" },
        score: 90,
      },
    },
    {
      match: /\b(dark|koyu|gece|siyah|dunkel|oscuro|sombre|escuro|gelap)\b/,
      action: {
        id: "cmd-theme-dark",
        kind: "command",
        title: copy.themeDarkTitle,
        subtitle: copy.themeDarkDesc,
        group: copy.appearanceGroup,
        chips: ["Dark"],
        command: { type: "theme", value: "dark" },
        score: 90,
      },
    },
    {
      match: /\b(light|acik|aydinlik|beyaz|hell|claro|clair|terang)\b/,
      action: {
        id: "cmd-theme-light",
        kind: "command",
        title: copy.themeLightTitle,
        subtitle: copy.themeLightDesc,
        group: copy.appearanceGroup,
        chips: ["Light"],
        command: { type: "theme", value: "light" },
        score: 90,
      },
    },
    {
      match: /\b(paylas|share|link|kopyala|copy)\b/,
      action: {
        id: "cmd-share",
        kind: "command",
        title: copy.shareCmdTitle,
        subtitle: copy.shareCmdDesc,
        group: copy.actionGroup,
        chips: ["URL"],
        command: { type: "share" },
        score: 88,
      },
    },
    {
      match: /\b(klasik|classic|eski|old|klassisch|clasica|classique|classica)\b/,
      action: {
        id: "cmd-classic",
        kind: "command",
        title: copy.classicCmdTitle,
        subtitle: copy.classicCmdDesc,
        group: copy.appearanceGroup,
        chips: [copy.classicLabel],
        command: { type: "classic" },
        score: 92,
      },
    },
  ];

  for (const s of sysCommands) {
    if (s.match.test(qNorm)) results.push(s.action);
  }

  for (const code of ENABLED_LANGS) {
    const meta = LANG_META[code];
    const target = norm(`${code} ${meta.name}`);
    if (tokens.some((tok) => tok === code || (tok.length >= 3 && target.includes(tok)))) {
      results.push({
        id: `cmd-lang-${code}`,
        kind: "command",
        title: `${copy.languageGroup}: ${meta.name}`,
        subtitle: meta.name,
        group: copy.languageGroup,
        chips: [code.toUpperCase()],
        command: { type: "lang", value: code },
        score: 91,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 6);
}
