// DiveeOI scientific benchmark — Coenx physics (JS engine vs native Rust sidecar)
// Implements scene complexity C1/C2/C3 from 06-methodology-and-experiments.md §3.1.
// Workload: heat chamber (dense dynamic bodies + static walls), fixed dt = 1/30 s,
// 60 warm-up steps, 900 measured steps per run, 5 measured runs after one JIT
// warm-up run — same protocol as packages/coenx-video/scripts/bench-live-physics.ts.
//
// Run: bun reports/scientific-research/benchmarks/bench-physics.ts   (from repo root)
// Out: reports/scientific-research/benchmarks/results/bench-physics.json
import { LivePhysicsWorld } from "../../../packages/coenx-video/src/physics/live"
import type { PhysicsSettings } from "../../../packages/coenx-video/src/model/types"
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { writeFileSync, mkdirSync } from "node:fs"
import { join, dirname } from "node:path"

const DT = 1 / 30
const WARMUP = 60
const STEPS = 900
const RUNS = 5

type Scene = { id: string; dyn: number; statics: number; grid: [number, number] }

function makeSettings(dyn: number, statics: number, [rows, cols]: [number, number]): PhysicsSettings {
  const W = 960
  const H = 540
  const bodies: PhysicsSettings["bodies"] = [
    { nodeId: "wall-left", mass: 0, isStatic: true, size: [20, H], position: [10, H / 2], velocity: [0, 0] },
    { nodeId: "wall-right", mass: 0, isStatic: true, size: [20, H], position: [W - 10, H / 2], velocity: [0, 0] },
    { nodeId: "wall-top", mass: 0, isStatic: true, size: [W, 20], position: [W / 2, 10], velocity: [0, 0] },
    { nodeId: "floor", mass: 0, isStatic: true, size: [W, 20], position: [W / 2, H - 10], velocity: [0, 0] },
  ]
  // Extra static pillars for the C3 class (8 statics total).
  const pillars = statics - 4
  for (let p = 0; p < pillars; p++) {
    const px = W * (0.25 + 0.5 * (p % 2))
    const py = H * (0.3 + 0.4 * Math.floor(p / 2))
    bodies.push({ nodeId: `pillar-${p}`, mass: 0, isStatic: true, size: [16, 90], position: [px, py], velocity: [0, 0] })
  }
  let index = 0
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      index++
      if (index > dyn) break
      bodies.push({
        nodeId: `molecule-${index}`,
        mass: 1,
        size: [24, 24],
        restitution: 0.6,
        position: [90 + (col * (W - 180)) / Math.max(cols - 1, 1) + (row % 2) * 30, 80 + (row * (H - 160)) / Math.max(rows - 1, 1)],
        velocity: [(index % 2 === 0 ? 1 : -1) * (60 + index * 7), (index % 3 - 1) * 50],
      })
    }
  }
  return { gravity: [0, 980], bodies }
}

function runJs(settings: PhysicsSettings): { msPerStep: number; events: number } {
  const world = new LivePhysicsWorld(settings, new Map())
  let events = 0
  for (let i = 0; i < WARMUP; i++) events += world.step(DT).length
  const started = performance.now()
  for (let i = 0; i < STEPS; i++) events += world.step(DT).length
  const elapsed = performance.now() - started
  return { msPerStep: elapsed / STEPS, events }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

function findNativeBinary(): string {
  const configured = process.env.COENX_VIDEO_NATIVE
  if (configured && existsSync(configured)) return configured
  const root = new URL("../../../", import.meta.url).pathname
  const target = join(root, "packages/coenx-video/native/coenx-video-native/target/release/coenx-video-native")
  if (existsSync(target)) return target
  return ""
}

function simulateNative(binary: string, settings: PhysicsSettings, steps: number): Promise<{ ms: number; frames: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], { stdio: ["pipe", "pipe", "pipe"] })
    const stdout: Buffer[] = []
    const started = performance.now()
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk))
    child.once("error", reject)
    child.once("close", () => {
      const ms = performance.now() - started
      try {
        const payload = JSON.parse(Buffer.concat(stdout).toString("utf8")) as { frames?: unknown[]; error?: string }
        if (payload.error) return reject(new Error(payload.error))
        resolve({ ms, frames: payload.frames?.length ?? 0 })
      } catch (err) {
        reject(err as Error)
      }
    })
    child.stdin.end(JSON.stringify({ op: "simulate", steps, dt: DT, gravity: settings.gravity, bodies: settings.bodies }))
  })
}

const SCENES: Scene[] = [
  { id: "C1", dyn: 10, statics: 4, grid: [2, 5] },
  { id: "C2", dyn: 40, statics: 4, grid: [8, 5] },
  { id: "C3", dyn: 100, statics: 8, grid: [10, 10] },
]

const out: any = {
  benchmark: "coenx-physics",
  date: new Date().toISOString(),
  commit: process.env.DIVEEOI_COMMIT ?? "unrecorded",
  host_note: "laptop ababado-meo-wew (see record-env.sh)",
  dt: DT, warmup_steps: WARMUP, measured_steps_per_run: STEPS, runs: RUNS,
  js: [], native: [],
}

for (const scene of SCENES) {
  const settings = makeSettings(scene.dyn, scene.statics, scene.grid)
  runJs(settings) // JIT warm-up run, excluded
  const samples: number[] = []
  let events = 0
  for (let r = 0; r < RUNS; r++) {
    const res = runJs(settings)
    samples.push(res.msPerStep)
    events = res.events
  }
  out.js.push({ scene: scene.id, bodies: scene.dyn + scene.statics, dynamic: scene.dyn, samples, median_ms_per_step: median(samples), collision_events: events })
  console.log(`JS    ${scene.id} bodies=${scene.dyn + scene.statics} median=${median(samples).toFixed(4)} ms/step samples=[${samples.map((s) => s.toFixed(3)).join(", ")}] events=${events}`)
}

const binary = findNativeBinary()
if (binary) {
  for (const scene of SCENES) {
    const settings = makeSettings(scene.dyn, scene.statics, scene.grid)
    try {
      await simulateNative(binary, settings, WARMUP) // warm-up spawn
      const samples: number[] = []
      let frames = 0
      for (let r = 0; r < RUNS; r++) {
        const res = await simulateNative(binary, settings, STEPS)
        samples.push(res.ms / STEPS)
        frames = res.frames
      }
      out.native.push({ scene: scene.id, bodies: scene.dyn + scene.statics, samples, median_wall_ms_per_step: median(samples), frames_per_run: frames, note: "includes process spawn + JSON transport of all frames" })
      console.log(`NATIVE ${scene.id} bodies=${scene.dyn + scene.statics} median_wall=${median(samples).toFixed(4)} ms/step frames=${frames}`)
    } catch (err) {
      out.native.push({ scene: scene.id, error: String(err) })
      console.log(`NATIVE ${scene.id} ERROR ${err}`)
    }
  }
} else {
  console.log("native binary not found; skipping native comparison")
  out.native_error = "coenx-video-native binary not found"
}

const resultsDir = join(import.meta.dir, "results")
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, "bench-physics.json"), JSON.stringify(out, null, 2))
console.log("written:", join(resultsDir, "bench-physics.json"))
