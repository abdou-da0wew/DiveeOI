import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"
import type { PhysicsFixture, PhysicsFixtureManifest } from "./fixture-types"
import { percentile } from "./candidates/hash"
import type { CandidateAdapter, CandidateRun } from "./candidates/types"

const root = path.dirname(fileURLToPath(import.meta.url))
const fixtureRoot = path.resolve(root, "../../test/fixtures/physics/v1")
const outputRoot = path.resolve(root, "./results")
const onlyFixtures = new Set((process.env.PHYSICS_FIXTURES ?? "").split(",").filter(Boolean))
const onlyEngines = new Set((process.env.PHYSICS_ENGINES ?? "").split(",").filter(Boolean))
const repetitions = Math.max(1, Math.min(7, Number(process.env.PHYSICS_REPETITIONS ?? 3)))
const fixtureManifest = JSON.parse(
  await readFile(path.join(fixtureRoot, "manifest.json"), "utf8"),
) as PhysicsFixtureManifest
const fixtures = await Promise.all(
  fixtureManifest.scenarios
    .filter((entry) => onlyFixtures.size === 0 || onlyFixtures.has(entry.id))
    .map(
      async (entry) => JSON.parse(await readFile(path.join(fixtureRoot, `${entry.id}.json`), "utf8")) as PhysicsFixture,
    ),
)

const engineLoaders: Record<string, () => Promise<CandidateAdapter>> = {
  "coenx-live-custom": async () => (await import("./candidates/current-custom")).currentCustom,
  "rapier2d-deterministic-compat": async () => (await import("./candidates/rapier2d")).rapier2d,
  "box2d3-wasm-box2d-3.1.0": async () => (await import("./candidates/box2d3")).box2d3,
  "box2d3-wasm-box2d-3.3.0": async () => (await import("./candidates/box2d3-v7")).box2d3,
  "rapier3d-deterministic-compat": async () => (await import("./candidates/rapier3d")).rapier3d,
}
if (onlyEngines.size !== 1) {
  throw new Error(
    "Run one candidate per process with PHYSICS_ENGINES set; use matrix.ts for the sequential full matrix",
  )
}
const engineId = [...onlyEngines][0]
const loader = engineLoaders[engineId]
if (!loader) throw new Error(`Unknown benchmark engine: ${engineId}`)
const moduleImportStarted = performance.now()
const engine = await loader()
const moduleImportMs = performance.now() - moduleImportStarted
const engines: CandidateAdapter[] = [engine]

const packagePaths: Record<string, string[]> = {
  "coenx-live-custom": ["../../src/physics"],
  "rapier2d-deterministic-compat": ["node_modules/@dimforge/rapier2d-deterministic-compat"],
  "box2d3-wasm-box2d-3.1.0": ["node_modules/box2d3-wasm"],
  "box2d3-wasm-box2d-3.3.0": ["node_modules/box2d3-wasm-v7"],
  "rapier3d-deterministic-compat": ["node_modules/@dimforge/rapier3d-deterministic-compat"],
}
const runtimeAssetPaths: Record<string, string[]> = {
  "coenx-live-custom": ["../../src/physics/live.ts"],
  "rapier2d-deterministic-compat": [
    "node_modules/@dimforge/rapier2d-deterministic-compat/dist/rapier.mjs",
    "node_modules/@dimforge/rapier2d-deterministic-compat/dist/rapier_wasm2d.js",
    "node_modules/@dimforge/rapier2d-deterministic-compat/dist/rapier_wasm2d_bg.wasm",
  ],
  "box2d3-wasm-box2d-3.1.0": [
    "node_modules/box2d3-wasm/build/dist/es/entry.mjs",
    "node_modules/box2d3-wasm/build/dist/es/deluxe/Box2D.deluxe.mjs",
    "node_modules/box2d3-wasm/build/dist/es/deluxe/Box2D.deluxe.wasm",
  ],
  "box2d3-wasm-box2d-3.3.0": [
    "node_modules/box2d3-wasm-v7/build/dist/es/entry-compat.mjs",
    "node_modules/box2d3-wasm-v7/build/dist/es/compat/Box2D.compat.mjs",
    "node_modules/box2d3-wasm-v7/build/dist/es/compat/Box2D.compat.wasm",
  ],
  "rapier3d-deterministic-compat": [
    "node_modules/@dimforge/rapier3d-deterministic-compat/dist/rapier.mjs",
    "node_modules/@dimforge/rapier3d-deterministic-compat/dist/rapier_wasm3d.js",
    "node_modules/@dimforge/rapier3d-deterministic-compat/dist/rapier_wasm3d_bg.wasm",
  ],
}

async function directoryBytes(directory: string): Promise<number> {
  let total = 0
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const filename = path.join(directory, entry.name)
    if (entry.isDirectory()) total += await directoryBytes(filename)
    else if (entry.isFile()) total += (await stat(filename)).size
  }
  return total
}

function memorySample() {
  const usage = process.memoryUsage()
  return {
    rssBytes: usage.rss,
    heapUsedBytes: usage.heapUsed,
    externalBytes: usage.external,
    arrayBuffersBytes: usage.arrayBuffers,
  }
}

const report: Record<string, unknown> = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  host: {
    platform: process.platform,
    arch: process.arch,
    bun: Bun.version,
    cpu: os.cpus()[0]?.model ?? process.env.PROCESSOR_IDENTIFIER ?? null,
    logicalCores: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    processStartRssBytes: process.memoryUsage.rss(),
  },
  fixtureManifest: "../../test/fixtures/physics/v1/manifest.json",
  fixtureIds: fixtures.map((fixture) => fixture.id),
  repetitions,
  warmupRunsPerSupportedPair: 1,
  methodology: [
    "All engines receive the same stable insertion order, input event log, 1/60 s timestep, geometry and 100 pixels-per-meter unit conversion.",
    "One engine initialization (including WASM initialization) is timed separately before warmup. This is not browser page-load or total process cold-start time.",
    "Each engine/fixture pair gets one unmeasured warmup then N measured full-fixture runs.",
    "Per-step latency uses a host-side performance.now pair around only the engine step call; it includes timer/JS boundary overhead.",
    "setupMs covers world/body/collider/joint creation but not module initialization. elapsedMs covers setup, steps, checkpoint capture and cleanup.",
    "RSS/heap/external/ArrayBuffer deltas are process-level observations around a fixture, not isolated per-engine allocator measurements; Bun GC timing can affect them.",
    "Install footprint is the full package-directory byte sum, including declarations, JS, maps and WASM assets; it is not compressed browser transfer size.",
    "Rapier native world snapshots and Box2D/custom JSON state checkpoints are different capabilities and are never compared as equal snapshot implementations.",
    "Joint fixtures are skipped if unsupported; no adapter may silently discard a fixture constraint.",
    "Rapier 3D embeds each 2D fixture in the XY plane, with fixed 0.05 m depth and zero z gravity/velocity.",
  ],
  results: [] as unknown[],
}

for (const engine of engines) {
  const initBefore = performance.now()
  await engine.initialize?.()
  const initializationMs = performance.now() - initBefore
  const packageBytes = await Promise.all(
    (packagePaths[engine.id] ?? []).map(async (entry) => {
      const directory = path.resolve(root, entry)
      return { path: entry, bytes: await directoryBytes(directory) }
    }),
  )
  const runtimeAssets = await Promise.all(
    (runtimeAssetPaths[engine.id] ?? []).map(async (entry) => {
      const filename = path.resolve(root, entry)
      return { path: entry, bytes: (await stat(filename)).size }
    }),
  )
  const engineResults: unknown[] = []
  for (const fixture of fixtures) {
    if (fixture.joints.some((joint) => joint.type === "distance") && !engine.capabilities.distanceJoints) {
      engineResults.push({ fixtureId: fixture.id, skipped: "distance joints unsupported" })
      continue
    }
    if (fixture.joints.some((joint) => joint.type === "revolute") && !engine.capabilities.revoluteJoints) {
      engineResults.push({ fixtureId: fixture.id, skipped: "revolute joints unsupported" })
      continue
    }
    Bun.gc(true)
    const memoryBefore = memorySample()
    const peakRssBeforeBytes = process.resourceUsage().maxRSS * 1024
    try {
      await engine.run(fixture)
      const runs: CandidateRun[] = []
      for (let index = 0; index < repetitions; index++) {
        const result = await engine.run(fixture)
        runs.push({
          engine: engine.id,
          version: engine.version,
          fixtureId: fixture.id,
          bodyCount: fixture.bodies.length,
          jointCount: fixture.joints.length,
          steps: fixture.durationSteps,
          ...result,
          capabilities: engine.capabilities,
        })
      }
      Bun.gc(true)
      const memoryAfter = memorySample()
      const peakRssAfterBytes = process.resourceUsage().maxRSS * 1024
      const representative = runs[Math.floor(runs.length / 2)]
      const allSameState = runs.every((run) => run.stateHash === runs[0].stateHash)
      const allSameCheckpoints = runs.every(
        (run) => JSON.stringify(run.statesAtCheckpoints) === JSON.stringify(runs[0].statesAtCheckpoints),
      )
      const stepLatencies = runs.flatMap((run) => run.stepLatencyMs)
      const snapshotCapture = runs.flatMap((run) => run.snapshotCaptureMs)
      const snapshotRestore = runs.flatMap((run) => run.snapshotRestoreMs)
      const elapsed = runs.map((run) => run.elapsedMs)
      const setup = runs.map((run) => run.setupMs)
      engineResults.push({
        engine: engine.id,
        version: engine.version,
        fixtureId: fixture.id,
        bodyCount: fixture.bodies.length,
        jointCount: fixture.joints.length,
        steps: fixture.durationSteps,
        elapsedSamplesMs: elapsed,
        setupSamplesMs: setup,
        stepLatencySamplesMs: stepLatencies,
        snapshotCaptureSamplesMs: snapshotCapture,
        snapshotRestoreSamplesMs: snapshotRestore,
        snapshotBytesSamples: runs.map((run) => run.snapshotBytes),
        elapsedMs: { min: Math.min(...elapsed), median: percentile(elapsed, 0.5), max: Math.max(...elapsed) },
        setupMs: { median: percentile(setup, 0.5) },
        stepLatencyMs: {
          p50: percentile(stepLatencies, 0.5),
          p95: percentile(stepLatencies, 0.95),
          p99: percentile(stepLatencies, 0.99),
        },
        checkpointStateHash: representative.stateHash,
        repeatDeterminism: { identicalFinalHash: allSameState, identicalCheckpointHashes: allSameCheckpoints },
        snapshotBytes: representative.snapshotBytes,
        snapshotCaptureMs: {
          count: snapshotCapture.length,
          total: snapshotCapture.reduce((sum, value) => sum + value, 0),
          median: percentile(snapshotCapture, 0.5),
          p95: percentile(snapshotCapture, 0.95),
        },
        snapshotRestoreMs: {
          count: snapshotRestore.length,
          total: snapshotRestore.reduce((sum, value) => sum + value, 0),
          median: percentile(snapshotRestore, 0.5),
          p95: percentile(snapshotRestore, 0.95),
        },
        snapshotRestore: representative.snapshotRestore,
        memoryDelta: {
          rssBytes: memoryAfter.rssBytes - memoryBefore.rssBytes,
          heapUsedBytes: memoryAfter.heapUsedBytes - memoryBefore.heapUsedBytes,
          externalBytes: memoryAfter.externalBytes - memoryBefore.externalBytes,
          arrayBuffersBytes: memoryAfter.arrayBuffersBytes - memoryBefore.arrayBuffersBytes,
          peakRssHighWaterIncreaseBytes: Math.max(0, peakRssAfterBytes - peakRssBeforeBytes),
        },
        memorySamples: { before: memoryBefore, after: memoryAfter },
        capabilities: engine.capabilities,
        adapterNotes: representative.notes,
      })
      console.log(
        `${engine.id.padEnd(34)} ${fixture.id.padEnd(32)} median=${percentile(elapsed, 0.5).toFixed(2)}ms p95step=${percentile(stepLatencies, 0.95).toFixed(4)}ms deterministic=${allSameState && allSameCheckpoints}`,
      )
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      const memoryAfter = memorySample()
      engineResults.push({
        fixtureId: fixture.id,
        failed: reason,
        memoryDelta: {
          rssBytes: memoryAfter.rssBytes - memoryBefore.rssBytes,
          heapUsedBytes: memoryAfter.heapUsedBytes - memoryBefore.heapUsedBytes,
        },
      })
      console.error(`${engine.id} ${fixture.id}: ${reason}`)
    }
  }
  report.results.push({
    engine: engine.id,
    version: engine.version,
    moduleImportMs,
    wasmInitializationMs: initializationMs,
    packageBytes,
    runtimeAssets,
    runtimeAssetTotalBytes: runtimeAssets.reduce((sum, asset) => sum + asset.bytes, 0),
    capabilities: engine.capabilities,
    fixtures: engineResults,
  })
}

await mkdir(outputRoot, { recursive: true })
const suffix = new Date().toISOString().replaceAll(":", "-")
const out = process.env.PHYSICS_OUTPUT_PATH ?? path.join(outputRoot, `physics-candidate-${engine.id}-${suffix}.json`)
await writeFile(out, `${JSON.stringify(report, null, 2)}\n`)
console.log(`\nSaved: ${out}`)
