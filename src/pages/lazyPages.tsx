import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react";
import type { ToolRoute } from "../lib/langPath";

export type PageId = "sizing" | ToolRoute;

type PageLoader = () => Promise<{ default: ComponentType }>;

const LOADERS: Record<PageId, PageLoader> = {
  sizing: () => import("./SizingPage").then((m) => ({ default: m.SizingPage })),
  fit: () => import("./FitPage").then((m) => ({ default: m.FitPage })),
  vllm: () => import("./VllmPage").then((m) => ({ default: m.VllmPage })),
  decode: () => import("./DecodePage").then((m) => ({ default: m.DecodePage })),
  anatomy: () => import("./AnatomyPage").then((m) => ({ default: m.AnatomyPage })),
  compare: () => import("./ComparePage").then((m) => ({ default: m.ComparePage })),
  train: () => import("./TrainPage").then((m) => ({ default: m.TrainPage })),
  config: () => import("./ConfigPage").then((m) => ({ default: m.ConfigPage })),
  serving: () => import("./ServingPage").then((m) => ({ default: m.ServingPage })),
  plan: () => import("./PlanPage").then((m) => ({ default: m.PlanPage })),
  gpucompare: () => import("./GpuComparePage").then((m) => ({ default: m.GpuComparePage })),
  learn: () => import("./LearnPage").then((m) => ({ default: m.LearnPage })),
};

const LOADED: Partial<Record<PageId, ComponentType>> = {};

const LAZY_PAGES = Object.fromEntries(
  (Object.keys(LOADERS) as PageId[]).map((id) => [
    id,
    lazy(() =>
      LOADERS[id]().then((mod) => {
        LOADED[id] = mod.default;
        return mod;
      })
    ),
  ])
) as Record<PageId, LazyExoticComponent<ComponentType>>;

/** Preloads a single tool page's chunk before the first client render so the
 *  prerendered HTML swaps cleanly with zero Suspense fallback flash. */
export function preloadPage(id: PageId): Promise<ComponentType> {
  const cached = LOADED[id];
  if (cached) return Promise.resolve(cached);
  return LOADERS[id]().then((mod) => {
    LOADED[id] = mod.default;
    return mod.default;
  });
}

/** Renders a tool page: synchronously from `pages` (SSR) or `LOADED` (preloaded),
 *  otherwise via React.lazy + Suspense on client navigation. */
export function PageView({
  page,
  pages,
}: {
  page: PageId;
  pages?: Record<PageId, ComponentType>;
}) {
  const Sync = pages?.[page] ?? LOADED[page];
  if (Sync) return <Sync />;
  const Lazy = LAZY_PAGES[page];
  return (
    <Suspense fallback={<div className="min-h-[40vh]" aria-busy="true" />}>
      <Lazy />
    </Suspense>
  );
}
