// GPU embed probe: transformers.js 3.8.1 + onnxruntime-node 1.31.1 on the MX250.
// Usage: bun gpu-embed-test.mjs <localModelDirParent> [device]
import { readFileSync } from "node:fs"

const modelParent = process.argv[2]
const device = process.argv[3] ?? "cuda"
if (!modelParent) { console.error("usage: bun gpu-embed-test.mjs <models-parent-dir> [device]"); process.exit(1) }

console.log("== loading transformers.js (local-only)")
const t = await import("@huggingface/transformers")
t.env.allowRemoteModels = false
t.env.allowLocalModels = true
t.env.localModelPath = modelParent

const repo = "Xenova/bge-m3"
const t0 = Date.now()
let pipe
try {
  pipe = await t.pipeline("feature-extraction", repo, {
    dtype: "int8",
    device,
    session_options: { intraOpNumThreads: 4, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false },
  })
} catch (err) {
  console.log("CUDA-INIT-FAILED:", String(err).slice(0, 300))
  process.exit(2)
}
console.log(`init ms: ${Date.now() - t0}`)

const texts = ["What is photosynthesis?", " ¿Cómo funciona la fotosíntesis?"]
const t1 = Date.now()
const out = await pipe(texts, { pooling: "cls", normalize: true })
const ms = Date.now() - t1
const data = out.data
const dims = out.dims ?? [texts.length, (out.dimensions ?? 0)]
console.log(`embed ms: ${ms} dataLen: ${data.length} dims: ${JSON.stringify(out.dims ?? out.dimensions ?? null)}`)

// sanity: norm of first vector
const d = Number(out.dims?.[1] ?? out.dimensions ?? 1024)
let sum = 0
for (let i = 0; i < d; i++) sum += data[i] * data[i]
console.log("norm0:", Math.sqrt(sum).toFixed(6))

const t2 = Date.now()
await pipe(texts, { pooling: "cls", normalize: true })
console.log(`embed2 ms: ${Date.now() - t2}`)
console.log(device === "cuda" ? "GPU-OK" : "CPU-BASELINE-OK")
