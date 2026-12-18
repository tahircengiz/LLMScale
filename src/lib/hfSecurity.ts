// Hugging Face repository security telemetry — derived strictly from live Hub
// metadata (`securityRepoStatus` from `?blobs=true&securityStatus=true`, the
// repository file list `siblings`, and `config.json`'s `auto_map`).
//
// React-free so scripts/test-security.ts can verify every state under Node.

export interface HfSecurityIssue {
  path: string;
  level?: string;
}

export interface HfSecurityRepoStatus {
  scansDone: boolean;
  filesWithIssues: HfSecurityIssue[];
}

export type SecurityTone = "safe" | "warn" | "danger" | "pending";
export type WeightFormatKind = "safetensors" | "gguf" | "mixed" | "pickle" | "other";

export interface HfSecuritySummary {
  /** Overall verdict across HF repo scan, weight serialization, and custom code. */
  tone: SecurityTone;
  /** Live Hub `securityRepoStatus` (undefined when the API omitted it). */
  repoStatus?: HfSecurityRepoStatus;
  /** Weight serialization format detected from repository file listing. */
  weightFormat: WeightFormatKind;
  safetensorsCount: number;
  ggufCount: number;
  /** Legacy pickle-serialized files (.bin, .pt, .pth, .pkl, .pickle, .ckpt). */
  pickleFiles: string[];
  /** True when config.json declares `auto_map` (requires trust_remote_code). */
  hasAutoMap: boolean;
  /** Python source files shipped inside the repository. */
  pythonFiles: string[];
  /** Total files listed by the repository. */
  fileCount: number;
  gated: boolean;
}

const PICKLE_EXT = /\.(bin|pt|pth|pkl|pickle|ckpt)$/i;
const SAFETENSORS_EXT = /\.safetensors$/i;
const GGUF_EXT = /\.gguf$/i;
const PYTHON_EXT = /\.py$/i;
const WARN_LEVEL = /^(warn|warning|caution|info|low|unscanned|pending)$/i;

/** Parse Hugging Face's `securityRepoStatus` object safely. */
export function parseSecurityRepoStatus(raw: unknown): HfSecurityRepoStatus | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.scansDone !== "boolean") return undefined;
  const rawIssues = Array.isArray(r.filesWithIssues) ? r.filesWithIssues : [];
  const filesWithIssues: HfSecurityIssue[] = [];
  for (const item of rawIssues) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.path !== "string" || !obj.path) continue;
    filesWithIssues.push({
      path: obj.path,
      level: typeof obj.level === "string" && obj.level ? obj.level : undefined,
    });
  }
  return { scansDone: r.scansDone, filesWithIssues };
}

/** Classify an individual HF `filesWithIssues` entry as danger vs warn. */
export function issueSeverity(issue: HfSecurityIssue): "danger" | "warn" {
  if (issue.level && WARN_LEVEL.test(issue.level.trim())) return "warn";
  return "danger";
}

/** Build a truthful, verifiable security summary from live HF Hub data. */
export function buildSecuritySummary(input: {
  repoStatus?: HfSecurityRepoStatus;
  files?: string[];
  cfg?: unknown;
  gated: boolean;
}): HfSecuritySummary {
  const files = input.files ?? [];
  let safetensorsCount = 0;
  let ggufCount = 0;
  const pickleFiles: string[] = [];
  const pythonFiles: string[] = [];

  for (const f of files) {
    if (SAFETENSORS_EXT.test(f)) safetensorsCount++;
    else if (GGUF_EXT.test(f)) ggufCount++;
    else if (PICKLE_EXT.test(f)) pickleFiles.push(f);
    if (PYTHON_EXT.test(f)) pythonFiles.push(f);
  }

  let weightFormat: WeightFormatKind;
  const hasSafeWeights = safetensorsCount > 0 || ggufCount > 0;
  if (hasSafeWeights && pickleFiles.length > 0) weightFormat = "mixed";
  else if (safetensorsCount > 0) weightFormat = "safetensors";
  else if (ggufCount > 0) weightFormat = "gguf";
  else if (pickleFiles.length > 0) weightFormat = "pickle";
  else weightFormat = "other";

  const autoMap = (input.cfg as Record<string, unknown> | null | undefined)?.auto_map;
  const hasAutoMap = Boolean(autoMap && typeof autoMap === "object" && Object.keys(autoMap as object).length > 0);

  const issues = input.repoStatus?.filesWithIssues ?? [];
  const hasDangerIssue = issues.some((i) => issueSeverity(i) === "danger");
  const hasAnyIssue = issues.length > 0;

  let tone: SecurityTone;
  if (hasDangerIssue) {
    tone = "danger";
  } else if (hasAnyIssue) {
    tone = "warn";
  } else if (input.repoStatus && !input.repoStatus.scansDone) {
    tone = "pending";
  } else if (weightFormat === "pickle" || hasAutoMap || pythonFiles.length > 0) {
    tone = "warn";
  } else if (input.repoStatus?.scansDone) {
    tone = "safe";
  } else {
    tone = "pending";
  }

  return {
    tone,
    repoStatus: input.repoStatus,
    weightFormat,
    safetensorsCount,
    ggufCount,
    pickleFiles,
    hasAutoMap,
    pythonFiles,
    fileCount: files.length,
    gated: input.gated,
  };
}
