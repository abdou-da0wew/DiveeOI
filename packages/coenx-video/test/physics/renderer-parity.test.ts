import { afterAll, describe, expect, it, setDefaultTimeout } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { compileInteractiveProject } from "../../src/compiler/interactive"
import { packCoenx, unpackCoenx } from "../../src/container/pack"
import { LivePhysicsWorld } from "../../src/physics/live"
import { simulatePhysics } from "../../src/physics/simulate"
import { simulatePhysicsFallback } from "../../src/physics/world"
import { renderStandardVideo } from "../../src/render/standard"
import { runBuffer } from "../../src/render/process"
import {
  createPhysicsParityComposition,
  PARITY_BALL_COLOR,
  PARITY_FRAME,
  PARITY_FPS,
  PARITY_HEIGHT,
  PARITY_WIDTH,
  parityPhysicsSettings,
} from "./parity-fixture"

setDefaultTimeout(60_000)

const chrome = Bun.which("google-chrome") ?? Bun.which("chromium") ?? Bun.which("chromium-browser")
const ffmpeg = process.env.COENX_VIDEO_FFMPEG ?? Bun.which("ffmpeg")
const tempRoots: string[] = []

afterAll(async () => {
  await Promise.all(tempRoots.map((root) => rm(root, { recursive: true, force: true })))
})

function liveWorldFrames() {
  const geometry = new Map([
    ["ball", { x: 80, y: 30, width: 24, height: 24 }],
    ["floor", { x: 160, y: 145, width: 300, height: 20 }],
  ])
  const world = new LivePhysicsWorld(parityPhysicsSettings, geometry)
  for (let frame = 0; frame < PARITY_FRAME; frame++) world.step(1 / PARITY_FPS)
  return world.poses().get("ball")!
}

function pixelCentroid(data: Uint8Array, width: number, height: number, scaleX = 1, scaleY = 1) {
  let count = 0
  let totalX = 0
  let totalY = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 3
      const red = data[offset]!
      const green = data[offset + 1]!
      const blue = data[offset + 2]!
      if (red > 175 && green < 75 && blue > 95) {
        count++
        totalX += x
        totalY += y
      }
    }
  }
  if (!count) throw new Error(`Could not find ball pixels for ${PARITY_BALL_COLOR}`)
  return { x: totalX / count / scaleX, y: totalY / count / scaleY, pixels: count }
}

async function browserCentroid(root: string, page: string) {
  if (!chrome) throw new Error("Chrome is not installed")
  const htmlPath = path.join(root, page)
  let html = await readFile(htmlPath, "utf8")
  const probe = `<script>
(() => {
  let physicsTicks = 0;
  let nextId = 0;
  const scheduled = new Set();
  let baseTime = 0;
  window.requestAnimationFrame = (callback) => {
    const id = ++nextId;
    scheduled.add(id);
    queueMicrotask(() => {
      if (!scheduled.delete(id)) return;
      const timestamp = baseTime + (++physicsTicks) * (1000 / ${PARITY_FPS});
      callback(timestamp);
      if (physicsTicks === ${PARITY_FRAME + 1} && window.__coenxParityHandle) {
        window.__coenxParityHandle.pause();
        const canvas = document.querySelector("[data-coenx-player] canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        let count = 0, xSum = 0, ySum = 0;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
          const offset = (y * canvas.width + x) * 4;
          const red = image.data[offset], green = image.data[offset + 1], blue = image.data[offset + 2];
          if (red > 175 && green < 75 && blue > 95) { count++; xSum += x; ySum += y; }
        }
        const marker = document.createElement("output");
        marker.id = "coenx-parity-result";
        marker.textContent = JSON.stringify({
          frame: ${PARITY_FRAME}, ticks: physicsTicks, count,
          x: xSum / count / (canvas.width / ${PARITY_WIDTH}),
          y: ySum / count / (canvas.height / ${PARITY_HEIGHT})
        });
        document.body.append(marker);
      }
    });
    return id;
  };
  window.cancelAnimationFrame = (id) => scheduled.delete(id);
  const playerRoot = document.querySelector("[data-coenx-player]");
  playerRoot.addEventListener("coenx:ready", event => {
    baseTime = performance.now();
    window.__coenxParityHandle = event.detail.handle;
    window.__coenxParityHandle.play();
  }, { once: true });
  window.addEventListener("error", event => { document.body.dataset.parityError = event.message; });
})();
</script>`
  if (!html.includes('<script type="module"')) throw new Error(`No module player entry in ${page}`)
  html = html.replace('<script type="module"', `${probe}<script type="module"`)
  await writeFile(htmlPath, html)

  const browserData = await mkdtemp(path.join(root, ".chrome-profile-"))
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname)
      const filename = path.resolve(root, `.${pathname}`)
      if (filename !== root && !filename.startsWith(root + path.sep)) return new Response("Not found", { status: 404 })
      const file = Bun.file(filename)
      if (!(await file.exists())) return new Response("Not found", { status: 404 })
      const mime = filename.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8"
      return new Response(file, { headers: { "content-type": mime } })
    },
  })
  try {
    const { stdout, stderr } = await runBuffer(
      chrome,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${browserData}`,
        "--virtual-time-budget=4000",
        "--dump-dom",
        `http://127.0.0.1:${server.port}/${page}`,
      ],
      { maxOutputBytes: 8 * 1024 * 1024 },
    )
    const output = stdout.toString("utf8")
    if (output.includes("data-parity-error")) throw new Error(`Browser parity runtime error: ${output.slice(-3000)}`)
    const match = /<output id="coenx-parity-result">([^<]+)<\/output>/.exec(output)
    if (!match?.[1])
      throw new Error(`Browser did not finish the frame probe. STDERR: ${stderr}\n${output.slice(-3000)}`)
    const result = JSON.parse(match[1]) as { frame: number; ticks: number; count: number; x: number; y: number }
    expect(result.frame).toBe(PARITY_FRAME)
    expect(result.ticks).toBe(PARITY_FRAME + 1)
    expect(result.count).toBeGreaterThan(0)
    return result
  } finally {
    server.stop(true)
    await rm(browserData, { recursive: true, force: true })
  }
}

describe("2D physics renderer parity", () => {
  it("keeps the Bun fallback and native bake simulation aligned with live playback", async () => {
    const live = liveWorldFrames()
    const fallback = simulatePhysicsFallback(parityPhysicsSettings, PARITY_FRAME, 1 / PARITY_FPS)
    const standard = await simulatePhysics(parityPhysicsSettings, PARITY_FRAME, { dt: 1 / PARITY_FPS })
    const fallbackBall = fallback[PARITY_FRAME]!.bodies.find((body) => body.nodeId === "ball")!
    const standardBall = standard[PARITY_FRAME]!.bodies.find((body) => body.nodeId === "ball")!

    expect(live.x).toBeCloseTo(fallbackBall.x, 9)
    expect(live.y).toBeCloseTo(fallbackBall.y, 9)
    expect(live.velocityX).toBeCloseTo(fallbackBall.velocityX, 9)
    expect(live.velocityY).toBeCloseTo(fallbackBall.velocityY, 9)
    expect(live.x).toBeCloseTo(standardBall.x, 9)
    expect(live.y).toBeCloseTo(standardBall.y, 9)
    expect(live.velocityY).toBeCloseTo(standardBall.velocityY, 9)
  })

  it.skipIf(!chrome)("matches Canvas playback in the development browser and packaged .coenx4 player", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-physics-parity-browser-"))
    tempRoots.push(root)
    const composition = createPhysicsParityComposition()
    const projectRoot = path.join(root, "development")
    await mkdir(path.join(projectRoot, "exports"), { recursive: true })
    const compiled = await compileInteractiveProject(composition, {
      projectRoot,
      outputDirectory: "exports/browser",
      renderer: "canvas",
    })
    const development = await browserCentroid(compiled.outputDirectory, "index.html")

    const packedPath = path.join(root, "physics-parity.coenx4")
    await packCoenx({ composition, projectRoot, outputPath: packedPath, renderer: "canvas" })
    const unpackedRoot = path.join(root, "unpacked")
    await unpackCoenx(packedPath, unpackedRoot)
    const packaged = await browserCentroid(unpackedRoot, "player.html")
    const expected = liveWorldFrames()
    expect(Math.abs(development.x - expected.x)).toBeLessThan(1.25)
    expect(Math.abs(development.y - expected.y)).toBeLessThan(1.25)
    expect(Math.abs(packaged.x - expected.x)).toBeLessThan(1.25)
    expect(Math.abs(packaged.y - expected.y)).toBeLessThan(1.25)
  })

  it.skipIf(!ffmpeg)("matches the decoded MP4 bake frame to the live browser/Bun pose", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "coenx-physics-parity-mp4-"))
    tempRoots.push(root)
    const video = await renderStandardVideo(createPhysicsParityComposition(), {
      projectRoot: root,
      outputPath: path.join(root, "physics-parity.mp4"),
      preset: "ultrafast",
      profile: {
        name: "low",
        maxWidth: PARITY_WIDTH,
        maxHeight: PARITY_HEIGHT,
        maxFps: PARITY_FPS,
        maxFrames: PARITY_FRAME + 2,
        maxNodes: 8,
        maxRasterChunkBytes: PARITY_WIDTH * PARITY_HEIGHT * 3 * 8,
        maxConcurrentRenders: 1,
        ffmpegThreads: 1,
      },
    })
    expect(existsSync(video.outputPath)).toBe(true)
    const { stdout } = await runBuffer(
      ffmpeg!,
      [
        "-v",
        "error",
        "-i",
        video.outputPath,
        "-vf",
        `select=eq(n\\,${PARITY_FRAME})`,
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
      ],
      { maxOutputBytes: PARITY_WIDTH * PARITY_HEIGHT * 3 + 4096 },
    )
    expect(stdout.byteLength).toBe(PARITY_WIDTH * PARITY_HEIGHT * 3)
    const baked = pixelCentroid(stdout, PARITY_WIDTH, PARITY_HEIGHT)
    const expected = liveWorldFrames()
    expect(Math.abs(baked.x - expected.x)).toBeLessThan(1.25)
    expect(Math.abs(baked.y - expected.y)).toBeLessThan(1.25)
  })
})
