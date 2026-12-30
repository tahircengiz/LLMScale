// The parts of the claude.ai artifact runtime this page uses: `claude.hot` keeps the
// page's state across a new version, `claude.use("sample")` asks the viewer's Claude.
// Neither is promised: off claude.ai, or for a viewer who has not granted it, both
// are missing and the page works without them.

export interface SampleTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  execute: (input: any) => unknown | Promise<unknown>;
}

export interface SampleOptions {
  onText?: (e: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  tools?: SampleTool[];
  modelTier?: "quick" | "default" | "complex";
  cache?: boolean;
}

export interface Sample {
  (input: string | { role: "user" | "assistant"; content: string }[], opts?: SampleOptions): Promise<{ text: string; truncated: boolean }>;
}

export interface SampleError {
  code?: string;
  message?: string;
  text?: string;
}

interface Hot {
  data?: unknown;
  ready?: (start: (data: unknown) => void) => void;
  snapshot?: (get: () => unknown) => void;
}

interface ClaudeRuntime {
  use?: (name: string) => Promise<unknown>;
  hot?: Hot;
}

function runtime(): ClaudeRuntime | undefined {
  return (window as unknown as { claude?: ClaudeRuntime }).claude;
}

/** Start the page with what claude.hot kept from the version before, or nothing. */
export function bootWithHot(start: (data: unknown) => void): void {
  const hot = runtime()?.hot;
  if (hot?.ready) hot.ready(start);
  else start(hot?.data ?? null);
}

/** Hand claude.hot the function that reads the page's state when a new version loads. */
export function keepOnReload(get: () => unknown): void {
  try {
    runtime()?.hot?.snapshot?.(get);
  } catch {
    /* a page off claude.ai has no hot reload: nothing to keep */
  }
}

/** The viewer's Claude, or null where this view cannot use it. */
export async function getSample(): Promise<Sample | null> {
  const rt = runtime();
  if (!rt?.use) return null;
  try {
    return ((await rt.use("sample")) as Sample | null) ?? null;
  } catch {
    return null;
  }
}
