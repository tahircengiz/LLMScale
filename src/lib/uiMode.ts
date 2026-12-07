// Preferred UI shell ("glass" default Liquid Glass hub/capsule vs "classic" top-bar).
// Stored in localStorage under `llmscale-ui`; overrideable via `?ui=classic` or `?ui=glass`.

export type UiMode = "glass" | "classic";

export const UI_STORAGE_KEY = "llmscale-ui";

export function isUiMode(v: unknown): v is UiMode {
  return v === "glass" || v === "classic";
}

/** Persist the visitor's chosen shell. */
export function saveUiMode(mode: UiMode): void {
  try {
    localStorage.setItem(UI_STORAGE_KEY, mode);
  } catch {
    /* localStorage unavailable */
  }
}

/** Resolve initial shell on the client: `?ui=` query wins (and persists, then strips
 *  the one-shot parameter from the URL), else stored preference, else `"glass"`. */
export function readUiMode(): UiMode {
  if (typeof window === "undefined") return "classic";
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("ui");
    if (isUiMode(q)) {
      saveUiMode(q);
      params.delete("ui");
      const rest = params.toString();
      const next = `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", next);
      return q;
    }
  } catch {
    /* ignore malformed query */
  }
  try {
    const saved = localStorage.getItem(UI_STORAGE_KEY);
    if (isUiMode(saved)) return saved;
  } catch {
    /* localStorage unavailable */
  }
  return "glass";
}
