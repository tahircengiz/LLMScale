// The models the Claude artifact lists, resolved ahead of time on a machine that can
// reach the Hub (scripts/genExploreModels.ts) and bundled with the page, which can
// reach nothing but its own files (docs/explore-artifact.md §3.3, K10).
import type { Dtype, ModelArch } from "../lib/calc.ts";
import type { ArchSource, WarningKey } from "../lib/hf.ts";

export interface ExploreModel {
  hfId: string;
  /** The catalog's display name, or the repository's name. */
  name: string;
  family: string;
  arch: ModelArch;
  /** What resolveModel detected, preselected as the site preselects it. */
  weightDtype?: Dtype;
  kvDtype?: Dtype;
  isMoE: boolean;
  source: ArchSource;
  gated: boolean;
  warning?: WarningKey;
  /** The Hub's downloads over the last 30 days when the list was made. */
  downloads?: number;
}

export interface ExploreData {
  /** The day the list was resolved (YYYY-MM-DD). */
  generated: string;
  models: ExploreModel[];
}

/** Lower-case words of a query, each of which must appear in the id or the name. */
export function searchModels(models: readonly ExploreModel[], query: string, limit = 12): ExploreModel[] {
  const words = query.toLowerCase().split(/[\s/_-]+/).filter(Boolean);
  if (words.length === 0) return models.slice(0, limit);
  const hits = models.filter((m) => {
    const hay = `${m.hfId} ${m.name} ${m.family}`.toLowerCase().replace(/[/_-]+/g, " ");
    return words.every((w) => hay.includes(w));
  });
  return hits.slice(0, limit);
}
