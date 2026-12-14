import { readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.dirname(fileURLToPath(import.meta.url))
const outputRoot = path.join(root, "results")
const repetitions = Math.max(1, Math.min(7, Number(process.env.PHYSICS_REPETITIONS ?? 3)))
const rounds = 5
const fixtureIds = (process.env.PHYSICS_FIXTURES ?? "").split(",").filter(Boolean)
const baseOrder = [
  "coenx-live-custom",
  "rapier2d-deterministic-compat",
  "box2d3-wasm-box2d-3.1.0",
  "box2d3-wasm-box2d-3.3.0",
  "rapier3d-deterministic-compat",
]

function percentile(values: number[], p: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]
}

function summary(values: number[]) {
  return {
    count: values.length,
    min: values.length ? Math.min(...values) : 0,
    median: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    max: values.length ? Math.max(...values) : 0,
    total: values.reduce((sum, value) => sum + value, 0),
  }
}

function medianSnapshots(samples: number[][]) {
  const count = Math.max(0, ...samples.map((sample) => sample.length))
  return Array.from({ length: count }, (_, index) =>
    percentile(
      samples.flatMap((sample) => (sample[index] === undefined ? [] : [sample[index]])),
      0.5,
    ),
  )
}

await Bun.$`mkdir -p ${outputRoot}`
const started = performance.now()
const processRuns: Array<{ round: number; position: number; engine: string; report: any }> = []
const roundOrders: string[][] = []
let host: Record<string, unknown> | undefined
let selectedFixtureIds: string[] = []

for (let round = 0; round < rounds; round++) {
  const order = [...baseOrder.slice(round), ...baseOrder.slice(0, round)]
  roundOrders.push(order)
  console.log(`\n=== Benchmark round ${round + 1}/${rounds}: ${order.join(" -> ")} ===`)

  for (let position = 0; position < order.length; position++) {
    const engine = order[position]
    const outputPath = path.join("/tmp", `coenx-physics-${process.pid}-${round}-${position}.json`)
    const child = Bun.spawn([process.execPath, "run", "bench.ts"], {
      cwd: root,
      env: {
        ...process.env,
        PHYSICS_ENGINES: engine,
        PHYSICS_REPETITIONS: String(repetitions),
        PHYSICS_FIXTURES: fixtureIds.join(","),
        PHYSICS_OUTPUT_PATH: outputPath,
      },
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    if (stdout) process.stdout.write(stdout)
    if (stderr) process.stderr.write(stderr)
    if (exitCode !== 0) throw new Error(`${engine} process exited with ${exitCode} in round ${round + 1}`)
    const report = JSON.parse(await readFile(outputPath, "utf8"))
    host ??= report.host
    selectedFixtureIds = report.fixtureIds
    processRuns.push({ round, position, engine, report: report.results[0] })
    await rm(outputPath, { force: true })
  }
}

const aggregated = baseOrder.map((engine) => {
  const runs = processRuns.filter((entry) => entry.engine === engine)
  const metadata = runs.map((entry) => entry.report)
  const first = metadata[0]
  const fixtures = selectedFixtureIds.map((fixtureId) => {
    const entries = metadata
      .map((candidate) => candidate.fixtures.find((item: any) => item.fixtureId === fixtureId))
      .filter(Boolean)
    if (entries[0]?.skipped || entries[0]?.failed) {
      return { fixtureId, skipped: entries[0].skipped, failed: entries[0].failed }
    }
    const elapsed = entries.flatMap((entry: any) => entry.elapsedSamplesMs ?? [])
    const setup = entries.flatMap((entry: any) => entry.setupSamplesMs ?? [])
    const step = entries.flatMap((entry: any) => entry.stepLatencySamplesMs ?? [])
    const capture = entries.flatMap((entry: any) => entry.snapshotCaptureSamplesMs ?? [])
    const restore = entries.flatMap((entry: any) => entry.snapshotRestoreSamplesMs ?? [])
    const snapshotBytes = medianSnapshots(entries.flatMap((entry: any) => entry.snapshotBytesSamples ?? []))
    const hashes = entries.map((entry: any) => entry.checkpointStateHash)
    const deterministic =
      entries.every(
        (entry: any) =>
          entry.repeatDeterminism?.identicalFinalHash && entry.repeatDeterminism?.identicalCheckpointHashes,
      ) && new Set(hashes).size === 1
    const restoreChecks = entries.map((entry: any) => entry.snapshotRestore)
    const snapshotRestore = {
      ...(restoreChecks[0] ?? {
        native: false,
        tested: false,
        matchesCheckpoint: null,
        checkpointStep: null,
      }),
      allProcessRoundsPassed: restoreChecks.every((check: any) => check.native)
        ? restoreChecks.every((check: any) => check.tested && check.matchesCheckpoint === true)
        : null,
    }
    const memory = entries.map((entry: any) => entry.memoryDelta ?? {})
    return {
      fixtureId,
      bodyCount: entries[0]?.bodyCount ?? 0,
      jointCount: entries[0]?.jointCount ?? 0,
      steps: entries[0]?.steps ?? 0,
      elapsedMs: summary(elapsed),
      setupMs: summary(setup),
      stepLatencyMs: {
        p50: percentile(step, 0.5),
        p95: percentile(step, 0.95),
        p99: percentile(step, 0.99),
        sampleCount: step.length,
      },
      checkpointStateHash: hashes[0] ?? null,
      repeatDeterminism: {
        identicalFinalHash: deterministic,
        identicalCheckpointHashes: deterministic,
        processRounds: runs.length,
      },
      snapshotBytes,
      snapshotCaptureMs: summary(capture),
      snapshotRestoreMs: summary(restore),
      snapshotRestore,
      memoryDelta: {
        rssBytesMedian: percentile(
          memory.map((entry: any) => entry.rssBytes ?? 0),
          0.5,
        ),
        heapUsedBytesMedian: percentile(
          memory.map((entry: any) => entry.heapUsedBytes ?? 0),
          0.5,
        ),
        externalBytesMedian: percentile(
          memory.map((entry: any) => entry.externalBytes ?? 0),
          0.5,
        ),
        peakRssHighWaterIncreaseBytesMax: Math.max(
          0,
          ...memory.map((entry: any) => entry.peakRssHighWaterIncreaseBytes ?? 0),
        ),
      },
      adapterNotes: entries[0]?.adapterNotes ?? [],
    }
  })
  return {
    engine,
    version: first.version,
    processRuns: runs.length,
    moduleImportMs: summary(metadata.map((entry) => entry.moduleImportMs)),
    wasmInitializationMs: summary(metadata.map((entry) => entry.wasmInitializationMs)),
    packageBytes: first.packageBytes,
    runtimeAssets: first.runtimeAssets,
    runtimeAssetTotalBytes: first.runtimeAssetTotalBytes,
    capabilities: first.capabilities,
    fixtures,
  }
})

const report = {
  schemaVersion: 5,
  generatedAt: new Date().toISOString(),
  fullMatrixWallTimeMs: performance.now() - started,
  host,
  fixtureManifest: "../../test/fixtures/physics/v1/manifest.json",
  fixtureIds: selectedFixtureIds,
  rounds,
  repetitionsPerProcess: repetitions,
  measuredRunCountPerFixture: rounds * repetitions,
  orderRotation: roundOrders,
  processIsolation:
    "one sequential Bun process per candidate per round; no other candidate WASM module is loaded in that process",
  methodology: [
    "Every engine receives the same fixture insertion order, shape dimensions, input event log, 1/60 s timestep and 100 px/m scale.",
    "Four rounds rotate engine order so each candidate is measured once in every process position, reducing thermal/CPU-frequency order bias.",
    "Each engine process imports only its selected adapter, initializes one WASM candidate, performs one warmup then N measured full-fixture runs, and exits before the next candidate starts.",
    "Module import and WASM initialization are timed separately; process startup is part of fullMatrixWallTimeMs.",
    "Per-step latency timers surround only engine.step calls. State extraction and snapshot work occur only at named checkpoints.",
    "Process RSS/heap/external deltas and maximum-RSS high-water growth are coarse host observations, not exact engine-owned allocations. Interpret them as indicative memory pressure, not a heap profiler.",
    "Installed package footprint includes package files. Runtime asset bytes sum the explicit JavaScript glue and WASM payload files; values are uncompressed and are not a compressed network transfer estimate.",
    "Rapier and Box2D 3.2 native world snapshots are restored or applied in-place and verified against the exact saved checkpoint hash. Box2D 3.1 core has a native snapshot API, but the selected box2d3-wasm 4.2.0 wrapper does not expose it; that adapter uses JSON state checkpoints only.",
    "Snapshot capture and restore timings are reported separately. JSON state checkpoint size/time and native engine snapshot size/time are different operations and should not be treated as equivalent.",
    "Joint fixtures are run only where a candidate implements their constraint types; unsupported constraints are never removed silently.",
  ],
  results: aggregated,
}

const suffix = new Date().toISOString().replaceAll(":", "-")
const outputPath = path.join(outputRoot, `physics-matrix-rotated-${suffix}.json`)
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`)
console.log(`\nSaved rotated isolated matrix: ${outputPath}`)
