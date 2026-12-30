// Resolves the Claude artifact's model list and writes src/explore/models.data.ts
// (docs/explore-artifact.md §3.3). Needs the Hub: run it on GTR9.
//   node scripts/genExploreModels.ts            write the list
//   node scripts/genExploreModels.ts --suggest  print each family's current first six
//
// Every model goes through the site's own resolveModel, so a listed model sizes in
// the artifact exactly as it does on the site when picked there.
import { writeFileSync } from "node:fs";
import { resolveModel } from "../src/lib/hf.ts";
import { KNOWN_MODELS } from "../src/lib/models.ts";
import type { ExploreData, ExploreModel } from "../src/explore/data.ts";
import { CATALOG_FAMILY, EXTRA_MODELS, FAMILIES } from "./explore/models.ts";

const OUT = new URL("../src/explore/models.data.ts", import.meta.url);
/** Hub tasks of models that generate text (docs/explore-artifact.md §3.2). */
const LLM_TASKS = new Set(["text-generation", "image-text-to-text", "any-to-any"]);
/** Names of quantized copies and of what is not a chat model. */
const NOT_LISTED = /gguf|fp8|nvfp4|mxfp|awq|gptq|int4|int8|w4a16|qat|guard|safeguard|embed|reward|-base\b/i;

async function suggest(): Promise<void> {
  const listed = new Set([...KNOWN_MODELS.map((m) => m.hfId), ...EXTRA_MODELS.map((m) => m.hfId)].map((id) => id.toLowerCase()));
  for (const f of FAMILIES) {
    const res = await fetch(`https://huggingface.co/api/models?author=${encodeURIComponent(f.org)}&sort=downloads&direction=-1&limit=60`);
    if (!res.ok) {
      console.log(`${f.name}: Hub answered ${res.status}`);
      continue;
    }
    const rows = ((await res.json()) as { id: string; downloads?: number; pipeline_tag?: string }[])
      .filter((r) => LLM_TASKS.has(r.pipeline_tag ?? "") && !NOT_LISTED.test(r.id) && (!f.match || f.match.test(r.id)))
      .slice(0, 6);
    console.log(`\n${f.name}`);
    for (const r of rows) console.log(`  ${listed.has(r.id.toLowerCase()) ? "listed " : "MISSING"}  ${r.id}  ${r.downloads ?? "?"}`);
  }
}

/** A repository's name written like the catalog's: "NVIDIA-Nemotron-3-Super-120B-A12B-BF16"
 *  as "Nemotron 3 Super 120B A12B", "gemma-4-E4B-it" as "Gemma 4 E4B IT". */
function displayName(hfId: string): string {
  const s = (hfId.split("/")[1] ?? hfId)
    .replace(/[-_]+/g, " ")
    .replace(/^NVIDIA /, "")
    .replace(/ BF16$/i, "")
    .replace(/ it$/, " IT");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Run `work` over `items`, `n` at a time. */
async function pool<T, R>(items: readonly T[], n: number, work: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]);
      }
    }),
  );
  return out;
}

async function generate(): Promise<void> {
  const seen = new Set<string>();
  const wanted: { hfId: string; family: string; name?: string }[] = [];
  for (const k of KNOWN_MODELS) {
    if (seen.has(k.hfId.toLowerCase())) continue;
    seen.add(k.hfId.toLowerCase());
    wanted.push({ hfId: k.hfId, family: CATALOG_FAMILY[k.family] ?? k.family, name: k.displayName });
  }
  for (const m of EXTRA_MODELS) {
    if (seen.has(m.hfId.toLowerCase())) continue;
    seen.add(m.hfId.toLowerCase());
    wanted.push(m);
  }

  const dropped: string[] = [];
  const resolved = await pool(wanted, 4, async (w): Promise<ExploreModel | null> => {
    const r = await resolveModel(w.hfId);
    if (!r.arch || r.arch.placeholder || !(r.arch.numParams > 0)) {
      dropped.push(`${w.hfId}: no architecture (${r.source}${r.warningKey ? ", " + r.warningKey : ""})`);
      return null;
    }
    // A catalog entry used as the architecture brings its own labels along.
    const { id: _id, displayName: _dn, family: _f, hfId: _h, gated: _g, isMoE: _m, ...arch } = r.arch as typeof r.arch & Record<string, unknown>;
    return {
      hfId: w.hfId,
      name: w.name ?? displayName(w.hfId),
      family: w.family,
      arch,
      ...(r.weightDtype ? { weightDtype: r.weightDtype } : {}),
      ...(r.kvDtype ? { kvDtype: r.kvDtype } : {}),
      isMoE: Boolean(r.isMoE),
      source: r.source,
      gated: r.gated,
      ...(r.warningKey ? { warning: r.warningKey } : {}),
      ...(typeof r.info?.downloads === "number" ? { downloads: r.info.downloads } : {}),
    };
  });

  // One entry per architecture among the additions: the catalog's models all stay, as
  // the site lists them (Llama 3.3 70B sizes as 3.1 70B, and people look for both by
  // name); an addition that sizes as an entry before it is left out.
  const byShape = new Map<string, ExploreModel>();
  const kept: ExploreModel[] = [];
  const catalog = new Set(KNOWN_MODELS.map((k) => k.hfId));
  for (const m of resolved) {
    if (!m) continue;
    const key = JSON.stringify([m.arch, m.weightDtype ?? null, m.kvDtype ?? null]);
    const twin = byShape.get(key);
    if (twin && !catalog.has(m.hfId)) {
      dropped.push(`${m.hfId}: sizes as ${twin.hfId}`);
      continue;
    }
    if (!twin) byShape.set(key, m);
    kept.push(m);
  }
  const order = new Map(FAMILIES.map((f, i) => [f.name, i]));
  kept.sort((a, b) => (order.get(a.family) ?? 99) - (order.get(b.family) ?? 99) || (b.downloads ?? 0) - (a.downloads ?? 0));
  const unknown = kept.filter((m) => !order.has(m.family)).map((m) => `${m.hfId} (${m.family})`);

  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const data: ExploreData = { generated: day, models: kept };
  writeFileSync(
    OUT,
    "// Written by scripts/genExploreModels.ts; edit scripts/explore/models.ts and run it again.\n" +
      'import type { ExploreData } from "./data.ts";\n\n' +
      `export const EXPLORE_DATA: ExploreData = ${JSON.stringify(data, null, 1)};\n`,
  );
  console.log(`${kept.length} models written to src/explore/models.data.ts (${wanted.length} asked)`);
  for (const line of dropped) console.log(`  left out  ${line}`);
  for (const line of unknown) console.log(`  family not in FAMILIES  ${line}`);
}

if (process.argv.includes("--suggest")) await suggest();
else await generate();
