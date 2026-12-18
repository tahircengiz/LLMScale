import type { CSSProperties } from "react";
import { issueSeverity, type HfSecuritySummary, type SecurityTone } from "../lib/hfSecurity";
import { useLang } from "../lib/i18n";

type TileStatus = SecurityTone | "neutral";

function toneColor(status: TileStatus): string {
  switch (status) {
    case "safe":
      return "var(--color-accent-400)";
    case "warn":
      return "var(--color-warn)";
    case "danger":
      return "var(--color-bad)";
    case "pending":
      return "var(--color-brand-400)";
    default:
      return "var(--color-slate-400)";
  }
}

function ShieldIcon({ tone }: { tone: SecurityTone }) {
  const col = toneColor(tone);
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
      <path
        d="M12 2.4L4.5 5.4v5.7c0 4.9 3.2 9.1 7.5 10.5 4.3-1.4 7.5-5.6 7.5-10.5V5.4L12 2.4z"
        fill={`color-mix(in srgb, ${col} 14%, transparent)`}
        stroke={col}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {tone === "safe" ? (
        <path
          d="M9 12.4l2.1 2.1 4.2-4.4"
          fill="none"
          stroke={col}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : tone === "warn" ? (
        <>
          <path d="M12 8.2v4.3" stroke={col} strokeWidth="2" strokeLinecap="round" />
          <circle cx="12" cy="15.6" r="1.15" fill={col} />
        </>
      ) : tone === "danger" ? (
        <path d="M9.5 9.5l5 5m0-5l-5 5" stroke={col} strokeWidth="2" strokeLinecap="round" />
      ) : (
        <circle
          cx="12"
          cy="12"
          r="3.4"
          fill="none"
          stroke={col}
          strokeWidth="1.8"
          strokeDasharray="10 6"
          className="hf-scan-spin"
        />
      )}
    </svg>
  );
}

function StatusDot({ status }: { status: TileStatus }) {
  const col = toneColor(status);
  if (status === "safe") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill={`color-mix(in srgb, ${col} 16%, transparent)`} />
        <path
          d="M5 8.2l2 2 4-4.2"
          fill="none"
          stroke={col}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === "warn") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill={`color-mix(in srgb, ${col} 16%, transparent)`} />
        <path d="M8 4.8v3.6" stroke={col} strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="8" cy="11" r="1" fill={col} />
      </svg>
    );
  }
  if (status === "danger") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill={`color-mix(in srgb, ${col} 16%, transparent)`} />
        <path d="M5.7 5.7l4.6 4.6m0-4.6l-4.6 4.6" stroke={col} strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (status === "pending") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
        <circle
          cx="8"
          cy="8"
          r="5.5"
          fill="none"
          stroke={col}
          strokeWidth="1.6"
          strokeDasharray="14 8"
          className="hf-scan-spin"
        />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="3" fill={col} opacity="0.65" />
    </svg>
  );
}

interface FlagChip {
  path: string;
  tag: string;
  status: "warn" | "danger";
}

export function HfScanBar({
  hfId,
  security,
  compact = false,
}: {
  hfId: string;
  security: HfSecuritySummary;
  compact?: boolean;
}) {
  const { t } = useLang();
  const col = toneColor(security.tone);
  const issues = security.repoStatus?.filesWithIssues ?? [];
  const hasCustomCode = security.hasAutoMap || security.pythonFiles.length > 0;
  const isPickleOnly = security.weightFormat === "pickle";

  // Headline & badge tailored to the exact trigger behind `security.tone`.
  let badgeLabel: string;
  let headline: string;
  if (security.tone === "danger") {
    badgeLabel = t("hfScan.badge.danger");
    headline = t("hfScan.headline.danger", { n: issues.length });
  } else if (issues.length > 0) {
    badgeLabel = t("hfScan.badge.warn");
    headline = t("hfScan.headline.warn", { n: issues.length });
  } else if (security.repoStatus && !security.repoStatus.scansDone) {
    badgeLabel = t("hfScan.badge.pending");
    headline = t("hfScan.headline.pending");
  } else if (!security.repoStatus) {
    badgeLabel = t("hfScan.badge.pending");
    headline = t("hfScan.headline.unavailable");
  } else if (isPickleOnly && hasCustomCode) {
    badgeLabel = t("hfScan.badge.warn");
    headline = t("hfScan.headline.pickleCode");
  } else if (isPickleOnly) {
    badgeLabel = t("hfScan.badge.pickle");
    headline = t("hfScan.headline.pickle");
  } else if (hasCustomCode) {
    badgeLabel = t("hfScan.badge.code");
    headline = t("hfScan.headline.code");
  } else {
    badgeLabel = t("hfScan.badge.safe");
    headline = t("hfScan.headline.safe");
  }

  // Tile 1: HF Repo Scan (securityRepoStatus)
  const repoTile: { value: string; detail: string; status: TileStatus } = issues.length
    ? {
        value: t("hfScan.repo.issues", { n: issues.length }),
        detail: t("hfScan.repo.issuesDetail"),
        status: issues.some((i) => issueSeverity(i) === "danger") ? "danger" : "warn",
      }
    : security.repoStatus?.scansDone
      ? {
          value: t("hfScan.repo.clean"),
          detail: t("hfScan.repo.cleanDetail"),
          status: "safe",
        }
      : security.repoStatus
        ? {
            value: t("hfScan.repo.pending"),
            detail: t("hfScan.repo.pendingDetail"),
            status: "pending",
          }
        : {
            value: t("hfScan.repo.unknown"),
            detail: t("hfScan.repo.unknownDetail"),
            status: "neutral",
          };

  // Tile 2: Weight Serialization Format
  const safeCount = security.safetensorsCount + security.ggufCount;
  const weightsTile: { value: string; detail: string; status: TileStatus } =
    security.weightFormat === "safetensors"
      ? {
          value: t("hfScan.weights.safetensors"),
          detail: t("hfScan.weights.safetensorsDetail", { n: security.safetensorsCount }),
          status: "safe",
        }
      : security.weightFormat === "gguf"
        ? {
            value: t("hfScan.weights.gguf"),
            detail: t("hfScan.weights.ggufDetail", { n: security.ggufCount }),
            status: "safe",
          }
        : security.weightFormat === "mixed"
          ? {
              value: t("hfScan.weights.mixed"),
              detail: t("hfScan.weights.mixedDetail", { safe: safeCount, pickle: security.pickleFiles.length }),
              status: "safe",
            }
          : security.weightFormat === "pickle"
            ? {
                value: t("hfScan.weights.pickle"),
                detail: t("hfScan.weights.pickleDetail"),
                status: "warn",
              }
            : {
                value: t("hfScan.weights.other"),
                detail: t("hfScan.weights.otherDetail"),
                status: "neutral",
              };

  // Tile 3: Custom Python Code (trust_remote_code)
  const codeTile: { value: string; detail: string; status: TileStatus } = hasCustomCode
    ? {
        value: t("hfScan.code.present"),
        detail: security.hasAutoMap
          ? t("hfScan.code.autoMapDetail", { n: security.pythonFiles.length })
          : t("hfScan.code.pyOnlyDetail", { n: security.pythonFiles.length }),
        status: "warn",
      }
    : {
        value: t("hfScan.code.none"),
        detail: t("hfScan.code.noneDetail"),
        status: "safe",
      };

  // Tile 4: Repository Scope
  const scopeTile: { value: string; detail: string; status: TileStatus } = {
    value: t("hfScan.scope.files", { n: security.fileCount }),
    detail: security.gated ? t("hfScan.scope.gated") : t("hfScan.scope.open"),
    status: "neutral",
  };

  const tiles = [
    { label: t("hfScan.tile.repoScan"), ...repoTile },
    { label: t("hfScan.tile.weights"), ...weightsTile },
    { label: t("hfScan.tile.code"), ...codeTile },
    { label: t("hfScan.tile.scope"), ...scopeTile },
  ];

  // Collect concrete flagged files (HF security issues first, then pickle-only weights, then custom .py).
  const flags: FlagChip[] = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    if (seen.has(issue.path)) continue;
    seen.add(issue.path);
    const sev = issueSeverity(issue);
    flags.push({
      path: issue.path,
      tag: t("hfScan.flag.hfIssue", { level: issue.level ?? sev }),
      status: sev,
    });
  }
  if (isPickleOnly) {
    for (const f of security.pickleFiles) {
      if (seen.has(f)) continue;
      seen.add(f);
      flags.push({ path: f, tag: t("hfScan.flag.pickle"), status: "warn" });
    }
  }
  if (hasCustomCode) {
    for (const f of security.pythonFiles) {
      if (seen.has(f)) continue;
      seen.add(f);
      flags.push({ path: f, tag: t("hfScan.flag.remoteCode"), status: "warn" });
    }
  }
  const MAX_FLAGS = 4;
  const visibleFlags = flags.slice(0, MAX_FLAGS);
  const extraFlags = Math.max(0, flags.length - MAX_FLAGS);

  const treeUrl = `https://huggingface.co/${hfId}/tree/main`;

  return (
    <div
      role="region"
      aria-label={t("hfScan.aria")}
      style={{ "--scan-tone": col } as CSSProperties}
      className={
        "hf-scan-bar relative overflow-hidden rounded-2xl " +
        (compact ? "mt-2 p-2.5" : "mt-3 p-3")
      }
    >
      {/* Optical top hairline accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, transparent, ${col}, transparent)`,
          opacity: 0.85,
        }}
      />

      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            style={{
              background: `color-mix(in srgb, ${col} 12%, transparent)`,
              border: `1px solid color-mix(in srgb, ${col} 34%, transparent)`,
            }}
          >
            <ShieldIcon tone={security.tone} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold tracking-tight text-white">{headline}</span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  background: `color-mix(in srgb, ${col} 14%, transparent)`,
                  color: col,
                }}
              >
                {badgeLabel}
              </span>
            </div>
          </div>
        </div>

        <a
          href={treeUrl}
          target="_blank"
          rel="noreferrer"
          className="hf-scan-tile inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-brand-400 transition hover:opacity-85"
        >
          <span>{t("hfScan.treeLink")}</span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>

      {/* 4-tile real-data instrument rail */}
      <div className={"grid grid-cols-2 gap-1.5 sm:grid-cols-4 " + (compact ? "mt-2" : "mt-2.5")}>
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="hf-scan-tile flex items-start justify-between gap-2 rounded-xl px-2.5 py-1.5"
          >
            <div className="min-w-0">
              <div className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {tile.label}
              </div>
              <div className="mt-0.5 truncate text-xs font-semibold text-white">{tile.value}</div>
              <div className="truncate text-[11px] text-slate-400">{tile.detail}</div>
            </div>
            <StatusDot status={tile.status} />
          </div>
        ))}
      </div>

      {/* Flagged / noteworthy file chips */}
      {visibleFlags.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
          {visibleFlags.map((flag) => {
            const fcol = toneColor(flag.status);
            return (
              <a
                key={flag.path}
                href={`https://huggingface.co/${hfId}/blob/main/${flag.path.split("/").map(encodeURIComponent).join("/")}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] transition hover:opacity-85"
                style={{
                  background: `color-mix(in srgb, ${fcol} 12%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${fcol} 34%, transparent)`,
                }}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: fcol }} />
                <span className="truncate font-mono text-white">{flag.path}</span>
                <span className="shrink-0 text-slate-400">· {flag.tag}</span>
              </a>
            );
          })}
          {extraFlags > 0 && (
            <a
              href={treeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-400 hover:text-white"
            >
              {t("hfScan.flag.more", { n: extraFlags })}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
