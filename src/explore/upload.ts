// A model sized from its own files, for the Claude artifact (docs/explore-artifact.md §4.3).
//
// The artifact's content security policy blocks every other host, so the page cannot
// ask the Hub the way resolveModel does (hf.ts). It reads what the visitor drops in
// instead: config.json, and when they have them the safetensors index and ModelOpt's
// hf_quant_config.json. The steps follow resolveModel's, with the Hub's answers
// replaced by those files; nothing here touches the network.
import type { Dtype, ModelArch } from "../lib/calc.ts";
import { archFromConfig, countParams, detectKvDtype, detectWeightDtype, paramsFromName, parseConfigJson } from "../lib/hf.ts";
import { textConfig } from "../lib/layers.ts";
import { denseParamsOf, expertCount, withoutSpecLayers } from "../lib/moe.ts";
import { digestTensors, specTensors } from "../lib/tensors.ts";

/** Where the parameter count came from, said beside the figures. */
export type ParamSource = "manual" | "index" | "config" | "name";

export interface UploadFiles {
  /** config.json, as text. */
  config: string;
  /** model.safetensors.index.json, as text. */
  index?: string;
  /** hf_quant_config.json, as text. */
  hfQuant?: string;
  /** The repo id or the model's name: its quantization tag and a size guess. */
  name?: string;
  /** A parameter count the visitor typed; it wins over every other source. */
  params?: number;
}

export type UploadError = "config-json" | "config-arch" | "index-json" | "quant-json" | "params";

export type UploadResult =
  | {
      ok: true;
      arch: ModelArch;
      weightDtype?: Dtype;
      kvDtype?: Dtype;
      paramSource: ParamSource;
      modelType?: string;
      isMoE: boolean;
    }
  | { ok: false; error: UploadError };

/** Bytes a parameter takes in a checkpoint stored at this precision, for the 16- and
 *  32-bit ones only: a quantized checkpoint's files also hold scales and the layers it
 *  keeps in 16-bit, so its bytes do not divide into a count. */
const STORED_BYTES: Partial<Record<Dtype, number>> = { bf16: 2, fp16: 2, fp32: 4 };

function parseOptional(text: string | undefined): { ok: true; value: any } | { ok: false } {
  if (text === undefined || text.trim() === "") return { ok: true, value: null };
  try {
    return { ok: true, value: parseConfigJson(text) };
  } catch {
    return { ok: false };
  }
}

/** The total an index states: Transformers writes total_parameters beside total_size
 *  in newer checkpoints; otherwise the bytes at the checkpoint's own precision. */
function indexTotals(index: any, stored: Dtype | undefined): { params?: number; bytes?: number } {
  const meta = index?.metadata;
  const bytes = typeof meta?.total_size === "number" && meta.total_size > 0 ? meta.total_size : undefined;
  const per = stored ? STORED_BYTES[stored] : undefined;
  if (!per) return { bytes };
  const stated = typeof meta?.total_parameters === "number" && meta.total_parameters > 0 ? meta.total_parameters : undefined;
  return { params: stated ?? (bytes ? Math.round(bytes / per) : undefined), bytes };
}

export function resolveUpload(files: UploadFiles): UploadResult {
  let cfg: any;
  try {
    cfg = parseConfigJson(files.config);
  } catch {
    return { ok: false, error: "config-json" };
  }
  if (!cfg || typeof cfg !== "object") return { ok: false, error: "config-json" };
  const index = parseOptional(files.index);
  if (!index.ok) return { ok: false, error: "index-json" };
  const quant = parseOptional(files.hfQuant);
  if (!quant.ok) return { ok: false, error: "quant-json" };

  const name = (files.name ?? "").trim();
  const shape = archFromConfig(cfg, 0);
  if (!shape) return { ok: false, error: "config-arch" };
  const weightDtype = detectWeightDtype(name, cfg);
  const kvDtype = detectKvDtype(cfg, quant.value ?? undefined);
  const totals = indexTotals(index.value, weightDtype);

  // The count, from the first source that has one (docs/explore-artifact.md §4.3).
  let numParams = 0;
  let paramSource: ParamSource | undefined;
  if (files.params !== undefined && Number.isFinite(files.params) && files.params > 0) {
    [numParams, paramSource] = [files.params, "manual"];
  } else if (totals.params) {
    // Read like the Hub's count, so archFromConfig takes out a tied head the
    // checkpoint stores anyway (hf.ts, storedTiedHead), as the site does.
    [numParams, paramSource] = [totals.params, "index"];
  } else {
    const counted = denseParamsOf(shape, cfg);
    if (counted) [numParams, paramSource] = [counted, "config"];
    else {
      const guessed = paramsFromName(name);
      if (guessed > 0) [numParams, paramSource] = [guessed, "name"];
    }
  }
  if (!paramSource || !(numParams > 0)) return { ok: false, error: "params" };

  const arch = archFromConfig(cfg, numParams);
  if (!arch || !(arch.numParams > 0)) return { ok: false, error: "config-arch" };
  const c = textConfig(cfg);

  // A checkpoint that ships quantized is sized by its own files, as resolveModel
  // sizes it from the Hub's file list (hf.ts, sizeShipped).
  if (totals.bytes && (weightDtype === "int4" || weightDtype === "int8" || weightDtype === "fp8")) {
    arch.shipped = { dtype: weightDtype, bytes: totals.bytes };
  }
  // Speculative layers the index names no tensor of are not left out (hf.ts, specLayersMissing).
  const names = Object.keys(index.value?.weight_map ?? {});
  if (arch.specParams && names.length > 0 && specTensors(digestTensors(names), arch.numLayers).tensors === 0) {
    countParams(arch, withoutSpecLayers(c, arch.numLayers));
  }

  const modelType = c?.model_type ?? cfg.model_type;
  return {
    ok: true,
    arch,
    weightDtype,
    kvDtype,
    paramSource,
    modelType,
    isMoE: String(modelType ?? "").includes("moe") || (expertCount(c) ?? 0) > 1,
  };
}
