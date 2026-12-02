// packages/learning/src/embed/pipeline.ts
//
// Transformers.js wrapper for Xenova/bge-m3 (plan §4).
//
// Spike 1 confirmed: @huggingface/transformers v3 loads under Bun, the
// pipeline initializes, and inference produces correct normalized vectors.
// The v3 runtime bundles its own ONNX backend (WASM + native bindings via
// sharp), so we do NOT need a separate onnxruntime-node install.
//
// Critical invariants (plan §4.3):
//   - env.allowRemoteModels = false
//   - env.localModelPath points at our verified directory
//   - Transformers.js never downloads anything itself
//   - pooling: 'cls', normalize: true (fixed — changing invalidates vectors)

import { availableParallelism } from "node:os"
import { Effect, Schema } from "effect"
import { logDiagnostic } from "../diagnostics"
import { loadTransformers } from "./transformers-loader"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const EmbedSignature = Schema.Struct({
  repo: Schema.String,
  revision: Schema.String,
  dtype: Schema.Literals(["int8", "q4f16", "fp16", "fp32"]),
  maxLength: Schema.Number,
})
export type EmbedSignature = Schema.Schema.Type<typeof EmbedSignature>

export interface EmbedOptions {
  dtype: "int8" | "q4f16" | "fp16" | "fp32"
  device: "auto" | "cpu" | "wasm" | "cuda"
  maxLength: number
  batchSize: number
  intraOpThreads: "auto" | string
  interOpThreads: number
}

// ---------------------------------------------------------------------------
// Lazy-loaded pipeline
// ---------------------------------------------------------------------------

// The pipeline is a Transformers.js feature-extraction pipeline. We type it
// loosely because the actual return shape is complex and we only need
// `.dispose()` and the call signature.
//
// Transformers.js v3 returns a Tensor whose `.data` is a flat Float32Array.
// For a single text input, data has `dims` elements. For a batch of N texts,
// data has `N * dims` elements (concatenated, no separator). We split on
// `dims` in embedBatch.
type Pipeline = ((text: string | string[], opts?: { pooling?: "cls" | "mean"; normalize?: boolean }) => Promise<{ data: Float32Array; dims?: number[] }>) & { dispose?: () => Promise<void> }

// Detect the embedding dimension from the first successful inference.
// We can't know it until we run the pipeline once — the model config
// doesn't expose it in a stable way across versions.
let _dims: number | null = null

/**
 * Split a flat [count, dims] tensor buffer into one Float32Array per text.
 * Pure (dims passed in) so the corrupt-batch edge is unit-testable.
 *
 * Sprint 2 (4-j), closing 4-a's `_dims === null` observation: on a MULTI-text
 * batch with no recorded dims the old code fell back to `[data]` — one vector
 * for N texts. transformers.js v3 always carries tensor dims so the edge was
 * latent, but the ingest rejects vector-count mismatches and would fail every
 * batch of a freshly initialized worker. Now: when dims are unknown they are
 * DERIVED from the buffer shape (dims = length / count); a buffer that cannot
 * be tiled exactly returns null and embedBatch surfaces a typed EmbedError.
 */
export const splitBatch = (data: Float32Array, count: number, dims: number | null): Float32Array[] | null => {
  if (count <= 1) return [data]
  const per = dims ?? Math.floor(data.length / count)
  if (per <= 0 || data.length !== per * count) return null
  const out: Float32Array[] = []
  for (let i = 0; i < count; i++) {
    out.push(data.slice(i * per, (i + 1) * per))
  }
  return out
}
let _pipeline: Pipeline | null = null
let _config: EmbedOptions | null = null
let _modelDir: string | null = null
let _signature: EmbedSignature | null = null

export class EmbedError extends Schema.TaggedErrorClass<EmbedError>()("TargetedLearning.EmbedError", {
  message: Schema.String,
}) {}

const sameConfig = (a: EmbedOptions, b: EmbedOptions): boolean =>
  a.dtype === b.dtype &&
  a.device === b.device &&
  a.maxLength === b.maxLength &&
  a.batchSize === b.batchSize

/**
 * Initialize the pipeline. Idempotent — calling twice with the same config
 * is a no-op; calling with a different config reinitializes.
 *
 * The model files must already be present in `modelDir` (downloaded by the
 * Setup pipeline). We set `env.allowRemoteModels = false` so Transformers.js
 * never reaches the network.
 */
export const init = (modelDir: string, signature: EmbedSignature, options: EmbedOptions): Effect.Effect<void, EmbedError> =>
  Effect.gen(function* () {
    if (_pipeline && _config && sameConfig(_config, options) && _modelDir === modelDir) return

    // Try to load transformers.js. The import failure MUST fail the effect with a
    // real error: mapping it to null propagated a null failure through ensureEmbedder
    // into runIngest, whose top-level catch persisted String(null) == "null" as the
    // ingest error (the error:"null" defect, live-verified 2026-11-09).
    const transformers = yield* Effect.tryPromise({
      try: () => loadTransformers(),
      catch: (cause) =>
        new EmbedError({
          message: `transformers import failed: ${String(cause).slice(0, 300)}`,
        }),
    })

    // Configure for local-only operation (plan §4.3).
    transformers.env.allowRemoteModels = false
    transformers.env.allowLocalModels = true
    transformers.env.localModelPath = modelDir
    if (transformers.env.backends?.onnx?.wasm) {
      transformers.env.backends.onnx.wasm.proxy = false
    }

    // Map our dtype to Transformers.js dtype format.
    const dtypeMap: Record<EmbedOptions["dtype"], string> = {
      int8: "int8",
      q4f16: "q4f16",
      fp16: "fp16",
      fp32: "fp32",
    }

    // Device candidates in try order: "cuda" falls back to CPU automatically —
    // ORT-node builds may ship without the CUDA provider, and small GPUs may fail
    // EP init at runtime (MX250-class). "auto" keeps the library default.
    const deviceCandidates: Array<string | undefined> =
      options.device === "cuda" ? ["cuda", "cpu"] :
      options.device === "wasm" ? ["wasm"] :
      options.device === "cpu" ? ["cpu"] :
      [undefined]

    const createPipe = (deviceOpt: string | undefined) =>
      Effect.tryPromise({
        try: () =>
          createPipeline("feature-extraction", signature.repo, {
            dtype: dtypeMap[options.dtype],
            device: deviceOpt,
            // Arena/mem-pattern off: batches have different shapes every call and the arena otherwise
            // keeps the largest allocation forever (RSS grew to ~6 GB on the VDS).
            session_options: { intraOpNumThreads, interOpNumThreads, enableCpuMemArena: false, enableMemPattern: false },
          }),
        catch: (err: unknown) =>
          new EmbedError({
            message: `pipeline init failed (device=${deviceOpt ?? "default"}): ${String(err).slice(0, 300)}`,
          }),
      })

    // Always give ONNX Runtime explicit thread counts. Left unset it tries to pin threads to cores
    // and logs "pthread_setaffinity_np failed" in containers/VPS cpusets; the threads setting was
    // also never applied before.
    const cores = Math.max(1, availableParallelism())
    const parsedIntra = Number.parseInt(String(options.intraOpThreads), 10)
    const intraOpNumThreads = Number.isFinite(parsedIntra) && parsedIntra > 0 ? parsedIntra : cores
    const interOpNumThreads = Math.max(1, Number(options.interOpThreads) || 1)

    // Cast the factory, not the call: `pipeline()`'s overload union is too complex for
    // tsgo to represent when invoked with a string task + options object (TS2590) — this
    // is why the file carried `@ts-nocheck`. A narrow signature describes exactly the
    // feature-extraction call we make; runtime behavior is unchanged.
    const createPipeline = transformers.pipeline as unknown as (
      task: "feature-extraction",
      repo: string,
      options?: Record<string, unknown>,
    ) => Promise<Pipeline>
    let pipe: Pipeline | null = null
    let lastError: EmbedError | null = null
    for (const deviceOpt of deviceCandidates) {
      pipe = yield* createPipe(deviceOpt).pipe(
        Effect.catch((err) => {
          lastError = err
          return Effect.succeed(null as Pipeline | null)
        }),
      )
      if (pipe) {
        if (deviceOpt === "cuda") {
          yield* Effect.sync(() => logDiagnostic("embed", "device.cuda", { repo: signature.repo }, "info"))
        }
        break
      }
      if (deviceOpt === "cuda" && lastError) {
        yield* Effect.sync(() =>
          logDiagnostic("embed", "device.cuda_fallback_cpu", { repo: signature.repo, error: String(lastError).slice(0, 160) }, "warn"),
        )
      }
    }
    if (!pipe)
      return yield* Effect.fail(
        lastError ?? new EmbedError({ message: "pipeline init failed: no device candidate succeeded" }),
      )
    _pipeline = pipe
    _config = options
    _modelDir = modelDir
    _signature = signature
  })

/**
 * Embed a single text. Returns a 1024-dim Float32Array (CLS pooled, L2 normalized).
 * Pooling and normalization are FIXED — changing them invalidates every stored vector.
 */
export const embed = (text: string): Effect.Effect<Float32Array, EmbedError> =>
  Effect.gen(function* () {
    if (!_pipeline) {
      return yield* Effect.fail(
        new EmbedError({
          message: "Embedding pipeline not initialized. Call init() first, or run Setup.",
        }),
      )
    }
    const result = yield* Effect.tryPromise({
      try: () => _pipeline!(text, { pooling: "cls", normalize: true }),
      catch: (err) => new EmbedError({ message: `embed failed: ${String(err).slice(0, 200)}` }),
    })
    const data = result.data
    if (data.length === 0) {
      return yield* Effect.fail(new EmbedError({ message: "embed returned empty result" }))
    }
    // Record the dims for batch splitting.
    if (_dims === null) _dims = data.length
    return data
  })

/**
 * Embed a batch of texts. Returns one Float32Array per input.
 * Transformers.js v3 returns a flat Float32Array of length N*dims for
 * batched input; we split it on the dims boundary.
 */
export const embedBatch = (texts: string[]): Effect.Effect<Float32Array[], EmbedError> =>
  Effect.gen(function* () {
    if (!_pipeline) {
      return yield* Effect.fail(new EmbedError({ message: "Embedding pipeline not initialized." }))
    }
    if (texts.length === 0) return []
    const result = yield* Effect.tryPromise({
      try: () => _pipeline!(texts, { pooling: "cls", normalize: true }),
      catch: (err) => new EmbedError({ message: `embed batch failed: ${String(err).slice(0, 200)}` }),
    })
    const data = result.data
    if (data.length === 0) {
      return yield* Effect.fail(new EmbedError({ message: "embed batch returned empty result" }))
    }
    // Record dims from the batch shape if available.
    if (_dims === null && result.dims && result.dims.length >= 2) {
      _dims = result.dims[result.dims.length - 1]!
    }
    const vectors = splitBatch(data, texts.length, _dims)
    if (!vectors) {
      return yield* Effect.fail(
        new EmbedError({
          message: `embed batch returned ${data.length} floats for ${texts.length} texts — cannot split into per-text vectors`,
        }),
      )
    }
    // Dims were derived from the buffer shape: record them for later batches.
    if (_dims === null && vectors.length > 0) _dims = vectors[0]!.length
    return vectors
  })

/**
 * Unload the model to free memory. Called by the worker idle timer
 * (plan §4.4 — idleUnloadSec).
 */
export const unload = (): Effect.Effect<void, never> =>
  Effect.gen(function* () {
    if (_pipeline?.dispose) {
      // Disposal is best-effort, but a failing dispose used to fail this whole effect with
      // an `undefined` error value — record it as a diagnostic instead.
      yield* Effect.tryPromise({
        try: () => _pipeline!.dispose!().then(() => undefined),
        catch: (cause) => ({ disposeFailure: cause }),
      }).pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => logDiagnostic("embed", "pipeline.disposeFailed", { error: failure.disposeFailure }, "warn")),
        ),
        Effect.orElseSucceed(() => undefined),
      )
    }
    _pipeline = null
    _config = null
    _modelDir = null
    _signature = null
    _dims = null
  })

/**
 * Returns true if the pipeline is currently initialized with the given
 * signature + options. Used by the worker pool to decide whether to
 * re-init on a config change.
 */
export const isInitialized = (modelDir: string, signature: EmbedSignature, options: EmbedOptions): boolean =>
  _pipeline !== null &&
  _modelDir === modelDir &&
  _signature?.repo === signature.repo &&
  _signature?.revision === signature.revision &&
  _signature?.dtype === signature.dtype &&
  _config !== null &&
  sameConfig(_config, options)

/**
 * Returns the current signature + options, or null if not initialized.
 */
export const currentConfig: () => { signature: EmbedSignature; options: EmbedOptions; modelDir: string } | null = () =>
  _pipeline && _config && _modelDir && _signature
    ? { signature: _signature, options: _config, modelDir: _modelDir }
    : null
