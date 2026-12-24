import type { ModelArch } from "./calc.ts";

/** An architecture with values typed on the Custom tab, or null when one of them is
 *  not a size: zero heads make the KV cache NaN, a negative count makes it negative. */
export function withTyped(base: ModelArch, patch: Partial<ModelArch>): ModelArch | null {
  if (Object.values(patch).some((v) => typeof v === "number" && !(v > 0 && Number.isFinite(v)))) return null;
  // Values typed in are the user's own: no longer a placeholder, and counts read
  // from the old total (the checkpoint's bytes, active parameters, speculative
  // layers, lookup tables) no longer apply to a new one.
  const next: ModelArch = { ...base, ...patch, placeholder: undefined };
  if (patch.numParams !== undefined) next.shipped = next.activeParams = next.specParams = next.lookupParams = undefined;
  return next;
}
