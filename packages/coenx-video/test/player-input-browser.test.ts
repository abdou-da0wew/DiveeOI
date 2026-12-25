import { afterAll, describe, expect, it, setDefaultTimeout } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { compileInteractiveProject } from "../src/compiler/interactive"
import type { VideoComposition } from "../src/model/types"
import { runBuffer } from "../src/render/process"

setDefaultTimeout(60_000)

const chrome = Bun.which("google-chrome") ?? Bun.which("chromium") ?? Bun.which("chromium-browser")
const roots: string[] = []

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })))
})

function composition(): VideoComposition {
  return {
    version: 1,
    id: "player-input-browser",
    title: "Player input browser test",
    stage: { width: 320, height: 180, fps: 30 },
    initialState: {
      starts: 0,
      moves: 0,
      rawMoves: 0,
      ends: 0,
      cancels: 0,
      clicks: 0,
      hovers: 0,
      keyDown: 0,
      keyUp: 0,
      wheelUp: 0,
      precisionHits: 0,
    },
    scenes: [
      {
        id: "main",
        durationFrames: 300,
        nodes: [
          { id: "left", kind: "rect", x: 80, y: 90, width: 70, height: 60, fill: "#2563eb" },
          { id: "right", kind: "rect", x: 240, y: 90, width: 70, height: 60, fill: "#16a34a" },
          { id: "raw", kind: "rect", x: 160, y: 160, width: 60, height: 30, fill: "#f59e0b" },
          { id: "precision", kind: "rect", x: 40, y: 40, width: 6, height: 6, fill: "#ef4444" },
        ],
        interactions: [
          {
            id: "left-start",
            trigger: { type: "drag", targetId: "left", phase: "start" },
            actions: [{ type: "increment", key: "starts", amount: 1 }],
          },
          {
            id: "right-start",
            trigger: { type: "drag", targetId: "right", phase: "start" },
            actions: [{ type: "increment", key: "starts", amount: 1 }],
          },
          {
            id: "left-move",
            trigger: { type: "drag", targetId: "left", phase: "move" },
            actions: [{ type: "increment", key: "moves", amount: 1 }],
          },
          {
            id: "right-move",
            trigger: { type: "drag", targetId: "right", phase: "move" },
            actions: [{ type: "increment", key: "moves", amount: 1 }],
          },
          {
            id: "left-end",
            trigger: { type: "drag", targetId: "left", phase: "end" },
            actions: [{ type: "increment", key: "ends", amount: 1 }],
          },
          {
            id: "right-end",
            trigger: { type: "drag", targetId: "right", phase: "end" },
            actions: [{ type: "increment", key: "ends", amount: 1 }],
          },
          {
            id: "left-cancel",
            trigger: { type: "drag", targetId: "left", phase: "cancel" },
            actions: [{ type: "increment", key: "cancels", amount: 1 }],
          },
          {
            id: "right-cancel",
            trigger: { type: "drag", targetId: "right", phase: "cancel" },
            actions: [{ type: "increment", key: "cancels", amount: 1 }],
          },
          {
            id: "left-click",
            trigger: { type: "click", targetId: "left" },
            actions: [{ type: "increment", key: "clicks", amount: 1 }],
          },
          {
            id: "left-hover",
            trigger: { type: "hover", targetId: "left", phase: "enter" },
            actions: [{ type: "increment", key: "hovers", amount: 1 }],
          },
          {
            id: "key-down",
            trigger: { type: "key", key: "ArrowRight", phase: "down" },
            actions: [{ type: "increment", key: "keyDown", amount: 1 }],
          },
          {
            id: "key-up",
            trigger: { type: "key", key: "ArrowRight", phase: "up" },
            actions: [{ type: "increment", key: "keyUp", amount: 1 }],
          },
          {
            id: "wheel-up",
            trigger: { type: "wheel", targetId: "left", axis: "y", direction: "up" },
            actions: [{ type: "increment", key: "wheelUp", amount: 1 }],
          },
          {
            id: "raw-start",
            trigger: { type: "drag", targetId: "raw", phase: "start" },
            actions: [{ type: "increment", key: "starts", amount: 1 }],
          },
          {
            id: "raw-move",
            trigger: { type: "drag", targetId: "raw", phase: "move", raw: true },
            actions: [{ type: "increment", key: "rawMoves", amount: 1 }],
          },
          {
            id: "raw-end",
            trigger: { type: "drag", targetId: "raw", phase: "end" },
            actions: [{ type: "increment", key: "ends", amount: 1 }],
          },
          {
            id: "raw-cancel",
            trigger: { type: "drag", targetId: "raw", phase: "cancel" },
            actions: [{ type: "increment", key: "cancels", amount: 1 }],
          },
          {
            id: "precision-click",
            trigger: { type: "click", targetId: "precision" },
            actions: [{ type: "increment", key: "precisionHits", amount: 1 }],
          },
        ],
      },
    ],
  }
}

async function runInputProbe(root: string) {
  const projectRoot = path.join(root, "project")
  await mkdir(path.join(projectRoot, "exports"), { recursive: true })
  const result = await compileInteractiveProject(composition(), {
    projectRoot,
    outputDirectory: "exports/input",
  })
  const htmlPath = path.join(result.outputDirectory, "index.html")
  const html = await readFile(htmlPath, "utf8")
  const probe = `<script>
window.addEventListener("error", event => { document.documentElement.dataset.inputError = event.message; });
document.addEventListener("DOMContentLoaded", async () => {
  const progress = document.createElement("output");
  progress.id = "coenx-input-progress";
  progress.textContent = "dom-ready";
  document.body.append(progress);
  try {
    const composition = await fetch("./composition.json").then(response => response.json());
    const player = document.createElement("div");
    player.style.width = "640px";
    document.body.append(player);
    progress.textContent = "player-created";
    const handle = window.CoenxVideo.mount(player, composition);
    progress.textContent = "player-mounted";
    const stage = player.querySelector("canvas");
    if (!stage) throw new Error("mounted player did not create Canvas");
    const rect = stage.getBoundingClientRect();
    const captures = [];
    const releases = [];
    stage.setPointerCapture = pointerId => captures.push(pointerId);
    stage.hasPointerCapture = pointerId => captures.includes(pointerId) && !releases.includes(pointerId);
    stage.releasePointerCapture = pointerId => releases.push(pointerId);
    const px = value => rect.left + (value / 320) * rect.width;
    const py = value => rect.top + (value / 180) * rect.height;
    const pointer = (type, pointerId, x, y, pointerType = "touch", isPrimary = true) =>
      stage.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId, pointerType, isPrimary,
        button: 0, clientX: px(x), clientY: py(y)
      }));
    handle.play();
    progress.textContent = "playing";
    pointer("pointerdown", 11, 80, 90, "touch", true);
    pointer("pointerdown", 12, 240, 90, "touch", false);
    pointer("pointermove", 11, 100, 90);
    pointer("pointermove", 11, 120, 90);
    pointer("pointermove", 12, 260, 90);
    progress.textContent = "moves-queued";
    pointer("pointerup", 11, 120, 90);
    progress.textContent = "after-first-up";
    stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: px(80), clientY: py(90) }));
    pointer("pointercancel", 12, 260, 90);
    progress.textContent = "after-second-cancel";
    pointer("pointerdown", 13, 80, 90, "touch", true);
    pointer("pointermove", 13, 110, 90);
    pointer("lostpointercapture", 13, 110, 90);
    progress.textContent = "after-lost-capture";
    pointer("pointerdown", 14, 80, 90, "touch", true);
    pointer("pointermove", 14, 82, 90, "touch", true);
    pointer("pointerup", 14, 82, 90, "touch", true);
    progress.textContent = "after-touch-up";
    const hoverAfterTouch = handle.getState().hovers;
    pointer("pointerdown", 15, 80, 90, "mouse", true);
    pointer("pointermove", 15, 82, 90, "mouse", true);
    pointer("pointerup", 15, 82, 90, "mouse", true);
    progress.textContent = "after-mouse-up";
    stage.focus();
    stage.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    stage.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true, cancelable: true }));
    const wheel = new WheelEvent("wheel", {
      bubbles: true, cancelable: true, clientX: px(80), clientY: py(90), deltaY: -40
    });
    stage.dispatchEvent(wheel);
    progress.textContent = "after-wheel";

    for (const keyboard of [
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, isComposing: true }),
      new KeyboardEvent("keydown", { key: "Dead", bubbles: true }),
      new KeyboardEvent("keydown", { key: "Process", bubbles: true }),
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, repeat: true })
    ]) stage.dispatchEvent(keyboard);

    // Exercise the DOMMatrix fallback instead of Element.getBoxQuads().
    stage.getBoxQuads = undefined;
    stage.style.transform = "rotate(22deg) scale(0.9)";
    const transformStyle = getComputedStyle(stage);
    const matrix = new DOMMatrix(transformStyle.transform);
    const [originXText, originYText] = transformStyle.transformOrigin.split(" ");
    const originX = Number.parseFloat(originXText || "0") || 0;
    const originY = Number.parseFloat(originYText || "0") || 0;
    const parent = stage.offsetParent;
    if (!parent) throw new Error("transformed stage has no offset parent");
    const parentRect = parent.getBoundingClientRect();
    const layoutLeft = parentRect.left + parent.clientLeft + stage.offsetLeft - parent.scrollLeft;
    const layoutTop = parentRect.top + parent.clientTop + stage.offsetTop - parent.scrollTop;
    const local = new DOMPoint((40 / 320) * stage.offsetWidth - originX, (40 / 180) * stage.offsetHeight - originY).matrixTransform(matrix);
    const transformedClientX = layoutLeft + originX + local.x / local.w;
    const transformedClientY = layoutTop + originY + local.y / local.w;
    stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: transformedClientX, clientY: transformedClientY }));
    progress.textContent = "after-precision";
    const precisionHits = handle.getState().precisionHits;
    stage.style.transform = "";
    delete stage.getBoxQuads;

    // Raw samples dispatch synchronously, so lifecycle cancellation is tested without depending on extra RAFs.
    pointer("pointerdown", 31, 160, 160);
    pointer("pointermove", 31, 166, 160);
    pointer("pointermove", 31, 172, 160);
    pointer("pointerup", 31, 172, 160);

    // A blur, hidden-tab transition, and player disposal must cancel active drags and release capture.
    pointer("pointerdown", 17, 160, 160);
    pointer("pointermove", 17, 172, 160);
    window.dispatchEvent(new Event("blur"));
    progress.textContent = "after-blur";

    pointer("pointerdown", 18, 160, 160);
    pointer("pointermove", 18, 172, 160);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    progress.textContent = "after-visibility";

    pointer("pointerdown", 19, 160, 160);
    pointer("pointermove", 19, 172, 160);
    const activeElementIsStage = document.activeElement === stage;
    handle.pause();
    handle.destroy();
    progress.textContent = "after-destroy";
    const output = {
      starts: handle.getState().starts,
      moves: handle.getState().moves,
      rawMoves: handle.getState().rawMoves,
      ends: handle.getState().ends,
      cancels: handle.getState().cancels,
      clicks: handle.getState().clicks,
      precisionHits,
      hoverAfterTouch,
      hovers: handle.getState().hovers,
      keyDown: handle.getState().keyDown,
      keyUp: handle.getState().keyUp,
      wheelUp: handle.getState().wheelUp,
      captures: captures.sort((a,b) => a-b),
      releases: releases.sort((a,b) => a-b),
      activeElementIsStage
    };
    progress.textContent = "probe-complete";
    const marker = document.createElement("output");
    marker.id = "coenx-input-result";
    marker.textContent = JSON.stringify(output);
    document.body.append(marker);
  } catch (error) {
    const marker = document.createElement("output");
    marker.id = "coenx-input-error";
    marker.textContent = String(error);
    document.body.append(marker);
  }
}, { once: true });
</script>`
  const entryTag = '<script type="module" src="./assets/browser-entry.js"></script>'
  if (!html.includes(entryTag)) throw new Error("Compiled browser entry script was not found")
  await writeFile(
    htmlPath,
    html.replace(entryTag, `${probe}${entryTag}`).replace("data-coenx-player=", "data-coenx-disabled="),
  )
  const mime = (file: string) => {
    if (file.endsWith(".js")) return "text/javascript; charset=utf-8"
    if (file.endsWith(".json")) return "application/json; charset=utf-8"
    if (file.endsWith(".woff2")) return "font/woff2"
    if (file.endsWith(".css")) return "text/css; charset=utf-8"
    return "text/html; charset=utf-8"
  }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname)
      const file = path.resolve(result.outputDirectory, `.${pathname}`)
      if (file !== result.outputDirectory && !file.startsWith(result.outputDirectory + path.sep)) {
        return new Response("Not found", { status: 404 })
      }
      const data = Bun.file(file)
      if (!(await data.exists())) return new Response("Not found", { status: 404 })
      return new Response(data, { headers: { "content-type": mime(file) } })
    },
  })
  const browserData = await mkdtemp(path.join(os.tmpdir(), "coenx-input-chrome-"))
  try {
    const { stdout, stderr } = await runBuffer(
      chrome!,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${browserData}`,
        "--virtual-time-budget=10000",
        "--dump-dom",
        `http://127.0.0.1:${server.port}/index.html`,
      ],
      { maxOutputBytes: 8 * 1024 * 1024, timeoutMs: 50_000 },
    )
    const output = stdout.toString("utf8")
    expect(output).not.toContain("data-input-error")
    const resultMarker = '<output id="coenx-input-result">'
    const start = output.indexOf(resultMarker)
    const end = output.indexOf("</output>", start)
    const json = start >= 0 && end > start ? output.slice(start + resultMarker.length, end) : undefined
    if (!json) {
      const progressMarker = '<output id="coenx-input-progress">'
      const progressStart = output.indexOf(progressMarker)
      const progressEnd = output.indexOf("</output>", progressStart)
      const progressText =
        progressStart >= 0 && progressEnd > progressStart
          ? output.slice(progressStart + progressMarker.length, progressEnd)
          : "no progress marker"
      const errorMarker = '<output id="coenx-input-error">'
      const errorStart = output.indexOf(errorMarker)
      const errorEnd = output.indexOf("</output>", errorStart)
      const probeError =
        errorStart >= 0 && errorEnd > errorStart
          ? output.slice(errorStart + errorMarker.length, errorEnd)
          : "no runtime error marker"
      throw new Error(
        `Chrome input probe did not finish at ${progressText}: ${probeError}. STDERR: ${stderr}. DOM: ${output.slice(-5000)}`,
      )
    }
    return JSON.parse(json) as Record<string, unknown>
  } finally {
    server.stop(true)
    await rm(browserData, { recursive: true, force: true })
  }
}

describe("interactive input router browser lifecycle", () => {
  it.skipIf(!chrome)(
    "normalizes multi-pointer, coalescing, capture, cancellation, hover, keyboard, and wheel",
    async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), "coenx-player-input-browser-"))
      roots.push(root)
      const result = await runInputProbe(root)
      expect(result).toEqual({
        starts: 7,
        moves: 3,
        rawMoves: 5,
        ends: 2,
        cancels: 5,
        clicks: 0,
        hoverAfterTouch: 0,
        hovers: 1,
        keyDown: 1,
        keyUp: 1,
        wheelUp: 1,
        precisionHits: 1,
        captures: [11, 12, 13, 14, 15, 17, 18, 19, 31],
        releases: [11, 12, 14, 15, 17, 18, 19, 31],
        activeElementIsStage: true,
      })
    },
  )
})
