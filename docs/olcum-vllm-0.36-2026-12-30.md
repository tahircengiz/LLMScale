# vLLM 0.36.0 on an RTX 4070 Ti: overhead and speed, measured again (2026-12-30)

The overhead and speed constants came from vLLM 0.31.0 (docs/audit-2026-10-15/olcum-kampanyasi-2026-10-16.md). The same
models were started and timed again under 0.36.0, on the same card. Trimmed startup logs:
`scripts/fixtures/vllm/1230-*.txt`; timings: `scripts/fixtures/vllm/calib-rtx4070ti-2026-12-30.json`; checks:
`scripts/test-vllmlog.ts` and `scripts/test-audit3.ts`.

## Setup

| | |
|---|---|
| Card | X570, RTX 4070 Ti 12 GB (504.2 GB/s, 80.2 BF16 TFLOPS rated), driver 621.47 (617.14 in October), WSL2 |
| vLLM | 0.36.0 from PyPI, in a WSL distribution made for this and removed afterwards |
| Sampler | FlashInfer's kernels installed with `vllm download-kernels`, as vLLM's Docker image does; the `-plain` logs ran with `VLLM_USE_FLASHINFER_SAMPLER=0` |
| Memory | 10.70 of 11.99 GiB free before vLLM loaded anything; Windows holds most of the rest |
| Startups | `vllm serve` at its defaults for the memory share and the cache, `VLLM_LOGGING_LEVEL=DEBUG` |
| Speed | `--gpu-memory-utilization 0.85` (0.89 for the GPTQ MoE) and `--no-enable-extensible-kv-cache`, October's settings, FlashInfer's sampler off; three models again at the defaults |

Method, as in October. TTFT: one request, `max_tokens` 1, median of 5 after a warm-up. Decode: B requests at once,
128-token prompts, 129 tokens each with `ignore_eos`; per request the median gap between streamed tokens 10 to 120, then
the median over requests; two rounds. Prompts are fresh random token ids, so the prefix cache never helps.

## Startups (GiB)

"Kept free of the cache" is what was free at the start, less the weights and the cache: runtime, peak, graphs and margin.
The CUDA context was on the card before, so it is on neither side. Where the model left no room, vLLM prints a cache of 0
and the shortfall is worked out from its own figures.

| model | batch tokens / seqs | weights ours / vLLM | peak | kept free of the cache, ours / vLLM | cache |
|---|---|---:|---:|---:|---:|
| Qwen3-0.6B | 2,048 / 256 | 1.11 / 1.12 | 0.52 | 2.35 / 2.20 | 7.38 |
| Qwen3-0.6B | 8,192 / 1,024 | 1.11 / 1.12 | 2.05 | 4.90 / 4.93 | 4.65 |
| Qwen3-1.7B | 2,048 / 256 | 3.20 / 3.22 | 0.52 | 2.35 / 2.18 | 5.3 |
| Qwen3-4B | 2,048 / 256 | 7.49 / 7.56 | 0.53 | 2.43 / 2.30 | 0.84 |
| Qwen3-4B | 16,384 / 256 | 7.49 / 7.56 | 1.17 | 3.11 / 2.93 | 0.21 |
| Qwen3-4B | 8,192 / 1,024 | 7.49 / 7.56 | 2.08 | 4.98 / 4.91 | 0.0 |
| Qwen3-4B | 8,192 / 16 | 7.49 / 7.56 | 0.59 | 1.95 / 2.16 | 0.98 |
| Qwen2.5-7B-Instruct-AWQ | 2,048 / 256 | 5.19 / 5.28 | 1.04 | 2.86 / 2.80 | 2.62 |
| Qwen3-8B-FP8-dynamic | 2,048 / 256 | 8.79 / 8.80 | 0.53 | 2.43 / 2.32 | 0.0 |
| gemma-3-1b-it | 2,048 / 256 | 1.86 / 1.96 | 0.88 | 2.80 / 2.60 | 6.14 |
| gemma-3-1b-it | 8,192 / 1,024 | 1.86 / 1.96 | 3.52 | 7.88 / 7.90 | 0.84 |
| granite-4.0-h-micro | 2,048 / 256 | 5.94 / 5.97 | 0.37 | 2.25 / 2.13 | 2.6 |
| granite-3.1-1b-a400m-instruct | 2,048 / 256 | 2.49 / 2.50 | 0.24 | 1.95 / 1.82 | 6.38 |
| granite-3.1-3b-a800m-instruct | 2,048 / 256 | 6.14 / 6.17 | 0.27 | 2.04 / 2.03 | 2.5 |
| Qwen1.5-MoE-A2.7B-Chat-GPTQ-Int4 | 2,048 / 256 | 7.84 / 7.88 | 0.6 | 2.48 / 2.49 | 0.33 |
| Qwen2.5-VL-3B-Instruct | 2,048 / 256 | 6.99 / 7.16 | 2.13 | 4.55 / 4.56 | 0.0 |
| Qwen2.5-VL-3B-Instruct, --skip-mm-profiling | 2,048 / 256 | 6.99 / 7.16 | 0.53 | 2.43 / 2.42 | 1.12 |

## What changed since 0.31.0

- **Sampler.** The profile samples a second time through every option. With FlashInfer's kernels the peak is 14 bytes per
  sequence per vocabulary entry, without them about 6; under 0.31.0 it was 2.
- **Embedding table.** Models with code of their own in vLLM no longer hold a 16-bit copy at the peak. The ones vLLM runs
  through its Transformers backend do: Qwen3-4B went from 0.26 to 0.74 GiB with `--model-impl transformers`. FP16 instead of BF16
  is not the reason: Qwen3-1.7B peaked at 0.25 and 0.25 GiB.
- **Vision encoder.** Its peak no longer adds to the text side's; vLLM keeps the larger one.
- **Margin.** max(1 GiB, 0.75 × peak), as in the source, matched every log that prints it to within one step of the cache's
  rounding (0.06 GiB), on both branches.

Peak of the profiling pass, GiB:

| model | 0.36, FlashInfer sampler | 0.36, without it |
|---|---:|---:|
| qwen3-0.6b | 0.52 | 0.25 |
| qwen3-0.6b-big | 2.05 | 0.99 |
| qwen3-4b | 0.53 | 0.26 |
| qwen3-4b-big | 2.08 | 1.03 |
| gemma-3-1b | 0.88 | 0.41 |
| gemma-3-1b-big | 3.52 | 1.66 |
| qwen2.5-vl-3b | 2.13 | 2.13 |
| qwen2.5-vl-3b-skip | 0.53 | 0.26 |

The CUDA context took 0.19 GiB under WSL2. The 0.5 GiB the calculator counts stays: published Linux logs show 0.52 on an
H100 and an H200 and 0.49 on an L40S (docs/audit-2026-10-15/vllm-loglari.md).

## Decode: time between tokens (ms), 0.36.0 (0.31.0)

| model | 1 | 2 | 4 | 8 | 16 | 32 | 64 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen/Qwen3-0.6B | 3.28 (4.28) | 3.51 (4.54) | 3.67 (4.69) | 3.90 (4.97) | 4.33 (5.43) | 5.09 (6.29) | 6.95 (8.21) |
| Qwen/Qwen3-1.7B | 8.01 (9.02) | 8.29 (9.40) | 8.49 (9.59) | 8.71 (9.80) | 9.18 (10.27) | 10.27 (11.53) | 12.02 (13.42) |
| Qwen/Qwen3-4B | 17.91 (18.88) | – | 18.68 (19.84) | – | 19.60 (20.70) | – | – |
| Qwen/Qwen2.5-7B-Instruct-AWQ | 10.43 (11.48) | 10.49 (11.53) | 10.59 (11.64) | 10.80 (11.95) | 11.23 (12.36) | 12.17 (13.34) | – |
| ibm-granite/granite-3.1-1b-a400m-instruct | 2.67 (3.67) | 3.75 (4.64) | 4.40 (5.52) | 5.36 (6.32) | 6.23 (7.23) | 7.09 (8.03) | 8.12 (9.23) |
| ibm-granite/granite-3.1-3b-a800m-instruct | 4.87 (5.97) | 7.01 (8.00) | 9.02 (10.14) | 11.24 (12.38) | 13.06 (13.66) | 14.74 (15.79) | 16.61 (17.60) |
| Qwen/Qwen1.5-MoE-A2.7B-Chat-GPTQ-Int4 | 4.71 (5.73) | 5.70 (6.49) | 7.09 (8.55) | 10.34 (10.90) | 13.83 (14.54) | – | – |

Steps came about 1 ms shorter whatever the model or the batch. On this card 0.03 ms per layer now fits, with bandwidth at
92% as before. Published H100, H200 and L40S figures still fit 0.065 better, so cards we have not measured keep it.

## Time to first token (ms), 0.36.0 (0.31.0)

| model | 64 | 128 | 256 | 512 | 1024 | 2048 | 4096 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen/Qwen3-0.6B | 10.80 (12.75) | 10.72 (12.49) | 10.87 (12.30) | 14.09 (15.72) | 22.96 (24.19) | 45.29 (43.58) | 97.56 (97.88) |
| Qwen/Qwen3-1.7B | 12.98 (15.30) | 13.70 (15.27) | 18.39 (20.43) | 28.29 (28.12) | 50.23 (49.29) | 98.05 (96.43) | 205.41 (204.18) |
| Qwen/Qwen3-4B | 23.38 (24.91) | 26.36 (27.13) | 34.32 (35.95) | 60.20 (59.92) | 116.85 (115.47) | – | – |
| Qwen/Qwen2.5-7B-Instruct-AWQ | 19.12 (22.07) | – | 50.90 (52.73) | – | 185.82 (187.78) | – | 762.18 (767.62) |
| ibm-granite/granite-3.1-1b-a400m-instruct | 10.68 (12.10) | 11.11 (12.69) | 12.65 (14.52) | 14.89 (16.49) | 33.36 (30.96) | 40.44 (43.01) | 82.74 (88.72) |
| ibm-granite/granite-3.1-3b-a800m-instruct | 18.33 (19.75) | 19.35 (20.90) | 22.12 (23.71) | 26.19 (28.30) | 44.04 (46.15) | 77.05 (81.23) | 162.32 (171.33) |
| Qwen/Qwen1.5-MoE-A2.7B-Chat-GPTQ-Int4 | 21.92 (22.86) | – | 31.27 (33.91) | – | 83.31 (84.08) | – | 313.55 (313.96) |

The cost per request beyond the pass came to 4.7 ms (median of the 64-token prompts); the calculator counts 5.

## Not covered

- Gemma 3 4B ran out of memory after its profile at every setting, so it has no row. Its two peaks (0.86 GiB, and 0.42
  with `--skip-mm-profiling`) helped fit the vision term.
- One card, one GPU, WSL2. The driver changed together with vLLM, so the speed-up is not vLLM's alone for certain.
- ROCm was not measured under 0.36.0; it is counted without FlashInfer's kernels.
