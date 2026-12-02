// packages/learning/src/embed/transformers-loader.ts
//
// Loads @huggingface/transformers, preferring the embedding-runtime sidecar
// when running inside a compiled server binary. The binary bundles the
// package, but its native binding (onnxruntime-node / sharp) dlopens
// sibling .so files that are NOT extracted from $bunfs — the import fails
// with ERR_DLOPEN_FAILED (libonnxruntime.so.1). The sidecar runtime at
// ~/.local/share/diveeoi/embedding-runtime carries a complete, working
// node_modules (transformers 3.8.1 + onnxruntime-node + sharp), so we
// resolve through it via createRequire. In dev/source the normal import
// path is untouched.

import { existsSync } from "node:fs"
import path from "node:path"

let cached: any = null
let cachedFromSidecar = false

const SIDEcarRoot = () =>
  process.env.DIVEEOI_EMBEDDING_RUNTIME ??
  path.join(process.env.HOME ?? "", ".local", "share", "diveeoi", "embedding-runtime")

/**
 * Resolve the transformers module. Never throws for resolution reasons:
 * falls back to the normal (bundled/dependency) import when the sidecar is
 * missing or broken, letting the caller surface the original error.
 */
export async function loadTransformers(): Promise<any> {
  if (cached) return cached

  const sidecarRoot = SIDEcarRoot()
  const sidecarPkg = path.join(sidecarRoot, "package.json")
  const sidecarOrt = path.join(sidecarRoot, "node_modules", "onnxruntime-node")
  const sidecarTf = path.join(sidecarRoot, "node_modules", "@huggingface", "transformers")

  // In a compiled binary the bundled copy cannot dlopen its native bindings,
  // so prefer the sidecar whenever it exists (not only under $bunfs — a
  // sidecar is an explicit opt-in by its mere presence).
  if (existsSync(sidecarPkg) && existsSync(sidecarOrt) && existsSync(sidecarTf)) {
    try {
      const { createRequire } = await import("node:module")
      const req = createRequire(sidecarPkg)
      cached = req("@huggingface/transformers")
      cachedFromSidecar = true
      return cached
    } catch (err) {
      console.warn(
        `[transformers-loader] sidecar load failed (${String(err).slice(0, 160)}); falling back to bundled import`,
      )
    }
  }

  cached = await import("@huggingface/transformers")
  cachedFromSidecar = false
  return cached
}

/** Diagnostics: which copy is active? */
export function transformersSource(): "sidecar" | "bundled" | "unloaded" {
  if (!cached) return "unloaded"
  return cachedFromSidecar ? "sidecar" : "bundled"
}
