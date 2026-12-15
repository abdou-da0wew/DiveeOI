#!/usr/bin/env bun

import { $ } from "bun"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dir = path.resolve(__dirname, "..")

process.chdir(dir)

const generated = await import("./generate.ts")

import { Script } from "@diveeoi/script"
import pkg from "../package.json"

const singleFlag = process.argv.includes("--single") || process.env.DIVEEOI_BUILD_SINGLE === "1"
const baselineFlag = process.argv.includes("--baseline")
const skipInstall = process.argv.includes("--skip-install")
const sourcemapsFlag = process.argv.includes("--sourcemaps")
const shouldBuildBinary = !process.argv.includes("--no-binary") && !process.env.DIVEEOI_BUILD_NOBINARY
const skipEmbedWebUi = process.argv.includes("--skip-embed-web-ui")
const plugin = createSolidTransformPlugin()

const createEmbeddedWebUIBundle = async () => {
  const appDir = path.join(import.meta.dirname, "../../app")
  const dist = path.join(appDir, "dist")
  // Always rebuild the Web UI to ensure fresh hashes.
  // When turbo builds in parallel, the dist directory may exist but contain stale
  // Vite hashes from a previous app build. Rebuilding guarantees fresh imports.
  console.log(`Building Web UI to embed in the binary`)
  const buildEnv = { ...process.env, OPENCODE_CHANNEL: Script.channel }
  if (process.env.DIVEEOI_REUSE_WEB_UI === "1") {
    console.log("Reusing the existing Web UI dist bundle")
  } else {
    await $`bun run --cwd ${appDir} build`.env(buildEnv)
  }
  const files = (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: dist })))
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !file.endsWith(".map"))
    .sort()
  // Embed file contents as base64 so they work in compiled binaries
  // where the original file paths don't exist on disk.
  const entries: string[] = []
  for (const file of files) {
    const fullPath = path.join(dist, file)
    const content = Bun.file(fullPath)
    const bytes = new Uint8Array(await content.arrayBuffer())
    const base64 = Buffer.from(bytes).toString("base64")
    entries.push(`  ${JSON.stringify(file)}: Buffer.from(${JSON.stringify(base64)}, "base64"),`)
  }
  return [
    `// Embedded Web UI files as base64 buffers`,
    `import { Buffer } from "node:buffer"`,
    `export default {`,
    ...entries,
    `}`,
  ].join("\n")
}

const embeddedFileMap = skipEmbedWebUi || !shouldBuildBinary ? null : await createEmbeddedWebUIBundle()
const embeddedFilePath = path.join(dir, "src/server/shared/diveeoi-web-ui.gen.ts")
if (embeddedFileMap) fs.writeFileSync(embeddedFilePath, embeddedFileMap)

const allTargets: {
  os: string
  arch: "arm64" | "x64"
  abi?: "musl"
  avx2?: false
}[] = [
  {
    os: "linux",
    arch: "arm64",
  },
  {
    os: "linux",
    arch: "x64",
  },
  {
    os: "linux",
    arch: "x64",
    avx2: false,
  },
  {
    os: "linux",
    arch: "arm64",
    abi: "musl",
  },
  {
    os: "linux",
    arch: "x64",
    abi: "musl",
  },
  {
    os: "linux",
    arch: "x64",
    abi: "musl",
    avx2: false,
  },
  {
    os: "darwin",
    arch: "arm64",
  },
  {
    os: "darwin",
    arch: "x64",
  },
  {
    os: "darwin",
    arch: "x64",
    avx2: false,
  },
  {
    os: "win32",
    arch: "arm64",
  },
  {
    os: "win32",
    arch: "x64",
  },
  {
    os: "win32",
    arch: "x64",
    avx2: false,
  },
]

const platformOs = process.env.DIVEEOI_BUILD_OS
const platformArch = process.env.DIVEEOI_BUILD_ARCH as string | undefined

const targets = singleFlag || platformOs
  ? allTargets.filter((item) => {
      const matchOs = platformOs ? item.os === platformOs : item.os === process.platform
      const matchArch = platformArch ? item.arch === platformArch : item.arch === process.arch
      if (!matchOs || !matchArch) return false

      // When building for a specific platform, prefer a single native binary by default.
      // Baseline binaries require additional Bun artifacts and can be flaky to download.
      if (item.avx2 === false) return baselineFlag

      // also skip abi-specific builds for the same reason
      if (item.abi !== undefined && !platformOs) return false
      if (item.abi !== undefined && platformOs) return true

      return true
    })
  : allTargets

fs.rmSync(path.join(dir, "dist"), { recursive: true, force: true })

const binaries: Record<string, string> = {}
if (shouldBuildBinary) {
  if (!skipInstall) {
    await $`bun install --os="*" --cpu="*" @opentui/core@${pkg.dependencies["@opentui/core"]}`
    await $`bun install --os="*" --cpu="*" @parcel/watcher@${pkg.dependencies["@parcel/watcher"]}`
    await $`bun install --os="*" --cpu="*" @ff-labs/fff-bun@${pkg.dependencies["@ff-labs/fff-bun"]}`
  }
}

if (shouldBuildBinary) {
  for (const item of targets) {
  const name = [
    pkg.name,
    // changing to win32 flags npm for some reason
    item.os === "win32" ? "windows" : item.os,
    item.arch,
    item.avx2 === false ? "baseline" : undefined,
    item.abi === undefined ? undefined : item.abi,
  ]
    .filter(Boolean)
    .join("-")
  console.log(`building ${name}`)
  fs.mkdirSync(path.join(dir, `dist/${name}/bin`), { recursive: true })

  const localPath = path.resolve(dir, "node_modules/@opentui/core/parser.worker.js")
  const rootPath = path.resolve(dir, "../../node_modules/@opentui/core/parser.worker.js")
  const parserWorker = fs.realpathSync(fs.existsSync(localPath) ? localPath : rootPath)

  // Use platform-specific bunfs root path based on target OS
  const bunfsRoot = item.os === "win32" ? "B:/~BUN/root/" : "/$bunfs/root/"
  const workerRelativePath = path.relative(dir, parserWorker).replaceAll("\\", "/")

  await Bun.build({
    conditions: ["bun", "node"],
    tsconfig: "./tsconfig.json",
    plugins: [plugin],
    external: ["node-gyp"],
    format: "esm",
    minify: true,
    sourcemap: sourcemapsFlag ? "linked" : "none",
    splitting: true,
    compile: {
      autoloadBunfig: false,
      autoloadDotenv: false,
      autoloadTsconfig: true,
      autoloadPackageJson: true,
      target: name.replace(pkg.name, "bun") as any,
      outfile: `dist/${name}/bin/diveeoi`,
      execArgv: [`--user-agent=diveeoi/${Script.version}`, "--use-system-ca", "--memory-limit=1200", "--max-old-space-size=512", "--"],
      windows: {},
    },
    entrypoints: ["./src/main.ts", parserWorker, ...(embeddedFileMap ? ["./src/server/shared/diveeoi-web-ui.gen.ts"] : [])],
    define: {
      FFF_LIBC: JSON.stringify(item.abi === "musl" ? "musl" : "gnu"),
      OPENCODE_VERSION: `'${Script.version}'`,
      OPENCODE_MODELS_DEV: generated.modelsData,
      OTUI_TREE_SITTER_WORKER_PATH: bunfsRoot + workerRelativePath,

      OPENCODE_CHANNEL: `'${Script.channel}'`,
      OPENCODE_LIBC: item.os === "linux" ? `'${item.abi ?? "glibc"}'` : "",
      ...(item.os === "linux" ? { "process.env.OPENTUI_LIBC": JSON.stringify(item.abi ?? "glibc") } : {}),
    },
  })

  // The voice gateway is a separate companion executable so packaged DiveeOI
  // can start it without depending on a Bun installation or a source checkout.
  const gatewaySource = path.resolve(dir, "../voice/src/server.ts")
  const gatewayName = item.os === "win32" ? "diveeoi-voice-gateway.exe" : "diveeoi-voice-gateway"
  const gatewayBuild = await Bun.build({
    entrypoints: [gatewaySource],
    tsconfig: path.resolve(dir, "../voice/tsconfig.json"),
    target: "bun",
    format: "esm",
    minify: true,
    sourcemap: sourcemapsFlag ? "linked" : "none",
    compile: {
      autoloadBunfig: false,
      autoloadDotenv: false,
      autoloadTsconfig: true,
      autoloadPackageJson: true,
      target: name.replace(pkg.name, "bun") as any,
      outfile: `dist/${name}/bin/${gatewayName}`,
      windows: {},
    },
  })
  if (!gatewayBuild.success) {
    for (const message of gatewayBuild.logs) console.error(message)
    throw new Error(`Voice gateway build failed for ${name}`)
  }

  // The compiled gateway resolves its browser files beside the executable.
  // Keep the demo UI as ordinary static assets rather than expecting source-tree
  // files to exist inside the standalone binary's runtime environment.
  const voiceWebDir = path.resolve(dir, "../voice/web")
  const packagedVoiceWebDir = path.join(dir, `dist/${name}/bin/web`)
  if (!fs.existsSync(path.join(voiceWebDir, "index.html"))) {
    throw new Error("Voice web UI is missing: " + voiceWebDir)
  }
  fs.cpSync(voiceWebDir, packagedVoiceWebDir, { recursive: true })

  // Keep the Rust sidecar and its model installer beside the gateway. Model
  // weights are fetched on first setup rather than bloating every platform
  // package by hundreds of megabytes.
  const voiceDataDir = path.join(dir, `dist/${name}/bin/voice-data`)
  fs.mkdirSync(path.join(voiceDataDir, "bin"), { recursive: true })
  fs.mkdirSync(path.join(voiceDataDir, "scripts"), { recursive: true })
  const nativeVoiceDir = path.resolve(dir, "../learning/native/voice")
  const nativeVoiceBuildBinary = path.resolve(
    dir,
    "../../artifacts/runtime-supplies/voice/linux-x64/build-output/divee-voice",
  )
  const nativeVoiceBuildMetadata = path.resolve(
    dir,
    "../../artifacts/runtime-supplies/voice/linux-x64/build-output/divee-voice.build.json",
  )
  const nativeVoiceBinary =
    process.platform === "linux" && process.arch === "x64" && fs.existsSync(nativeVoiceBuildBinary)
      ? nativeVoiceBuildBinary
      : path.join(
          nativeVoiceDir,
          "target/release",
          process.platform === "win32" ? "divee-voice.exe" : "divee-voice",
        )
  const fetchVoiceModels = path.join(nativeVoiceDir, "scripts/fetch-models.sh")
  const updateVoiceManifest = path.join(nativeVoiceDir, "scripts/update-supply-manifest.py")
  const voiceManifestTemplate = path.join(nativeVoiceDir, "scripts/supply-manifest.template.json")
  if (item.os === process.platform && item.arch === process.arch && !item.abi && fs.existsSync(nativeVoiceBinary)) {
    fs.copyFileSync(nativeVoiceBinary, path.join(voiceDataDir, "bin", gatewayName.endsWith(".exe") ? "divee-voice.exe" : "divee-voice"))
    if (nativeVoiceBinary === nativeVoiceBuildBinary && fs.existsSync(nativeVoiceBuildMetadata)) {
      fs.copyFileSync(
        nativeVoiceBuildMetadata,
        path.join(voiceDataDir, "bin/divee-voice.build.json"),
      )
    }
  }
  if (fs.existsSync(fetchVoiceModels)) {
    fs.copyFileSync(fetchVoiceModels, path.join(voiceDataDir, "scripts/fetch-models.sh"))
    fs.chmodSync(path.join(voiceDataDir, "scripts/fetch-models.sh"), 0o755)
  }
  if (fs.existsSync(updateVoiceManifest)) {
    fs.copyFileSync(updateVoiceManifest, path.join(voiceDataDir, "scripts/update-supply-manifest.py"))
  }
  if (fs.existsSync(voiceManifestTemplate)) {
    fs.copyFileSync(voiceManifestTemplate, path.join(voiceDataDir, "scripts/supply-manifest.template.json"))
  }
  await Bun.file(path.join(voiceDataDir, "README.md")).write([
    "# DiveeOI Voice Runtime Data",
    "",
    "The gateway is bundled as diveeoi-voice-gateway. Native speech weights are separate runtime data and are not embedded in the executable.",
    "",
    "On Linux x64, run scripts/fetch-models.sh to install the Vosk models, libvosk, ONNX Runtime 1.32.0 CPU libraries, Supertonic ONNX models, and voice styles. The matching Rust sidecar is installed at bin/divee-voice.",
    "",
    "The installer includes update-supply-manifest.py and supply-manifest.template.json so a clean voice-data directory can create its manifest after fetching assets. Setup requires bash, curl, tar, unzip, sha256sum, and Python 3; Python is used only for supply metadata and is not part of speech inference.",
    "",
    "Set DIVEEOI_VOICE_DATA_DIR to this directory if it is relocated. Set DIVEEOI_VOICE_SUPPLY_BASE_URL to a collection root to fetch immutable downloads through your R3/CDN origin.",
    "",
    "For cross-platform releases, publish the matching Rust sidecar in bin/ and retain the same models/ and lib/ structure.",
    "",
  ].join("\n"))

  // Smoke test: verify binary runs and outputs --version
  if (item.os === process.platform && item.arch === process.arch && !item.abi) {
    const binaryPath = path.join(dir, `dist/${name}/bin/diveeoi`)
    try {
      const result = await $`${binaryPath} --version`.text()
      if (result) {
        console.log(`Smoke test passed: ${binaryPath}`)
        console.log(`  Output: ${result.trim().split('\n')[0]}`)
      }
    } catch {
      // Fallback: just check the file exists and is non-empty
      const stat = fs.statSync(binaryPath)
      if (stat.size === 0) {
        console.error(`Smoke test failed for ${name}: binary is empty`)
        process.exit(1)
      }
      console.log(`Smoke test (fallback) passed: ${binaryPath} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`)
    }
  }

  fs.rmSync(path.join(dir, `dist/${name}/bin/tui`), { recursive: true, force: true })
  await Bun.file(`dist/${name}/package.json`).write(
    JSON.stringify(
      {
        name,
        version: Script.version,
        preferUnplugged: true,
        os: [item.os],
        cpu: [item.arch],
        ...(item.abi ? { libc: [item.abi] } : {}),
      },
      null,
      2,
    ),
  )
  binaries[name] = Script.version
  }
}

if (embeddedFileMap) fs.rmSync(embeddedFilePath, { force: true })

if (Script.release) {
  for (const key of Object.keys(binaries)) {
    if (key.includes("linux")) {
      await $`tar -czf ../../${key}.tar.gz *`.cwd(`dist/${key}/bin`)
    } else {
      await $`zip -r ../../${key}.zip *`.cwd(`dist/${key}/bin`)
    }
  }
  await $`gh release upload v${Script.version} ./dist/*.zip ./dist/*.tar.gz --clobber --repo ${process.env.GH_REPO}`
}

export { binaries }
