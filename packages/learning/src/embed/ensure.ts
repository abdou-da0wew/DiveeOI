// packages/learning/src/embed/ensure.ts
//
// Lazily brings up the embedder from the registered runtime and the user's
// settings. Fails with a clear message when Setup has not downloaded the model.

import { existsSync } from "node:fs"
import path from "node:path"
import { totalmem } from "node:os"
import { Effect } from "effect"
import { getRuntime, modelFilesDir, onnxFileFor } from "../runtime"
import { withDefaults } from "../settings/defaults"
import { setTokenizer } from "../chunk"
import { EmbedError, init, type EmbedOptions } from "./pipeline"
import { loadTransformers } from "./transformers-loader"

type Tree = Record<string, unknown>

export const embedOptionsFrom = (userSettings?: Tree): EmbedOptions => {
  const emb = (withDefaults(userSettings).embedding ?? {}) as Tree
  return {
    dtype: (emb.dtype as EmbedOptions["dtype"]) ?? "int8",
    device: (emb.device as EmbedOptions["device"]) ?? "auto",
    maxLength: Number(emb.maxLength ?? 512),
    batchSize: Number(emb.batchSize ?? 16),
    intraOpThreads: (emb.intraOpThreads as EmbedOptions["intraOpThreads"]) ?? "auto",
    interOpThreads: Number(emb.interOpThreads ?? 1),
  } as EmbedOptions
}

let tokenizerTried = false
const tryTokenizer = async (repo: string) => {
  if (tokenizerTried) return
  tokenizerTried = true
  try {
    const t = await loadTransformers()
    const runtime = getRuntime()
    if (runtime) {
      t.env.localModelPath = runtime.modelDir
      t.env.allowRemoteModels = false
    }
    const tok: any = await t.AutoTokenizer.from_pretrained(repo)
    setTokenizer({ encode: (text: string) => ({ length: (tok.encode(text) as number[]).length }) })
  } catch {
    // chunk sizing falls back to the character estimate
  }
}

/** Confirms the model files are on disk and returns the embed options, without loading a session. */
export const checkModelFiles = (userSettings?: Tree): { options: EmbedOptions; modelDir: string; signature: { repo: string; revision: string; dtype: string; maxLength: number } } => {
  const runtime = getRuntime()
  if (!runtime) throw new Error("Targeted Learning is not running.")
  const options = embedOptionsFrom(userSettings)
  const onnx = path.join(modelFilesDir(runtime), "onnx", onnxFileFor(options.dtype))
  if (!existsSync(onnx)) throw new Error(`Embedding model (${options.dtype}) is not downloaded. Run Start Setup first.`)
  return {
    options,
    modelDir: runtime.modelDir,
    signature: { repo: runtime.manifest.repo, revision: runtime.manifest.revision, dtype: options.dtype, maxLength: options.maxLength },
  }
}

export const loadTokenizerForChunking = (repo: string) => tryTokenizer(repo)

// Repeatedly invoking the full BGE tokenizer for every sentence makes PDF
// chunking disproportionately expensive on 8 GiB-and-smaller machines. The
// chunker already has a language-aware estimator for boundaries; embedding
// still uses the real BGE tokenizer inside Transformers.js.
const shouldLoadExactChunkTokenizer = () => {
  const override = process.env.DIVEEOI_CHUNK_TOKENIZER
  if (override === "exact") return true
  if (override === "estimate") return false
  return totalmem() > 8 * 1024 ** 3
}

export const ensureEmbedder = (userSettings?: Tree): Effect.Effect<EmbedOptions, EmbedError> =>
  Effect.gen(function* () {
    const runtime = getRuntime()
    if (!runtime) return yield* Effect.fail(new EmbedError({ message: "Targeted Learning is not running." }))
    const options = embedOptionsFrom(userSettings)
    const onnx = path.join(modelFilesDir(runtime), "onnx", onnxFileFor(options.dtype))
    if (!existsSync(onnx)) {
      return yield* Effect.fail(
        new EmbedError({ message: `Embedding model (${options.dtype}) is not downloaded. Run Start Setup first.` }),
      )
    }
    yield* init(
      runtime.modelDir,
      { repo: runtime.manifest.repo, revision: runtime.manifest.revision, dtype: options.dtype, maxLength: options.maxLength },
      options,
    )
    if (shouldLoadExactChunkTokenizer()) {
      yield* Effect.promise(() => tryTokenizer(runtime.manifest.repo))
    }
    return options
  })
