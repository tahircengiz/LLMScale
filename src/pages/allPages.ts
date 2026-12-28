// Static page registry for synchronous SSR prerendering (src/entry-server.tsx).
// Never imported by the browser entry so each tool ships in its own chunk.

import type { ComponentType } from "react";
import type { PageId } from "./lazyPages";
import { SizingPage } from "./SizingPage";
import { FitPage } from "./FitPage";
import { VllmPage } from "./VllmPage";
import { DecodePage } from "./DecodePage";
import { AnatomyPage } from "./AnatomyPage";
import { ComparePage } from "./ComparePage";
import { TrainPage } from "./TrainPage";
import { ConfigPage } from "./ConfigPage";
import { ServingPage } from "./ServingPage";
import { PlanPage } from "./PlanPage";
import { GpuComparePage } from "./GpuComparePage";
import { LearnPage } from "./LearnPage";

export const ALL_PAGES: Record<PageId, ComponentType> = {
  sizing: SizingPage,
  fit: FitPage,
  vllm: VllmPage,
  decode: DecodePage,
  anatomy: AnatomyPage,
  compare: ComparePage,
  train: TrainPage,
  config: ConfigPage,
  serving: ServingPage,
  plan: PlanPage,
  gpucompare: GpuComparePage,
  learn: LearnPage,
};
