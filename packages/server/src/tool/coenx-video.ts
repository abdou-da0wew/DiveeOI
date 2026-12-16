// packages/server/src/tool/coenx-video.ts
//
// Coenx Video agent tools. These are the "direct tools" for the video
// pipeline: author CML, validate, render MP4, pack .coenx4 containers,
// make audio from text (voice gateway TTS), and verify the result frame
// by frame / stream by stream. The UI side tabs (video-side-tabs.tsx)
// auto-open a preview tab when a tool completes with metadata.outputPath.
//
// All rendering is in-process via @diveeoi/coenx-video (SVG/ImageMagick or
// native Rust/Cairo path); media checks shell out to ffmpeg/ffprobe.
// Font fallback: compositions must use the bundled font catalogue — the
// validate tool reports unknown families and the recommended fallbacks.

import { Effect, Schema } from "effect"
import { Database } from "@diveeoi/db/database/database"
import { Global } from "@diveeoi/db/global"
import { registerCoenxArtifact } from "./coenx-artifact"
import { CoenxSandboxExecTool } from "./coenx-sandbox"
import { existsSync, statSync, promises as fs } from "node:fs"
import path from "node:path"
import { InstanceState } from "@/effect/instance-state"
import * as Tool from "./tool"
import * as VoiceBridge from "@/voice/bridge"
import { getRuntime } from "@diveeoi/learning/runtime"
import { getRetrieved } from "@diveeoi/learning/grounding/turn-state"
import { attachedBookIds } from "./learning/book-access"
import { lessonSourceProblem } from "./coenx-video-lesson"
import { resolveCoenxVerificationState, validateCoenxContainerForVerification } from "./coenx-video-verification"
import { resolveCoenxInputPath, resolveCoenxOutputDirectories } from "./coenx-video-paths"
import { assertExternalDirectoryEffect } from "./external-directory"

type Meta = { [key: string]: unknown }

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const coenx = async () => {
  const format = await import("@diveeoi/coenx-video/format")
  const validation = await import("@diveeoi/coenx-video/validation")
  const capabilities = await import("@diveeoi/coenx-video/capabilities")
  const fonts = await import("@diveeoi/coenx-video/fonts")
  return { ...format, ...validation, capabilities, fonts }
}

/** Compile CML (+optional css/js) and validate against the profile. Never rejects. */
const compileAndValidateSafe = async (cml: string, css?: string, js?: string) => {
  try {
    const format = await import("@diveeoi/coenx-video/format")
    const validation = await import("@diveeoi/coenx-video/validation")
    const fonts = (await import("@diveeoi/coenx-video/fonts")) as any
    const composition = format.compileCmlProject({ markup: cml, styles: css, script: js })
    const summary = validation.validateCompositionV2(composition)
    // Font audit: every text node family must exist in the bundled catalogue,
    // otherwise report the recommended fallback (missing-glyph prevention).
    const families = new Set<string>()
    const walk = (nodes: Array<{ kind?: string; fontFamily?: string; children?: unknown[] }> | undefined) => {
      if (!nodes) return
      for (const node of nodes) {
        if (node.fontFamily) families.add(node.fontFamily)
        if (Array.isArray((node as any).children)) walk((node as any).children)
      }
    }
    walk((composition as any).stage?.nodes ?? (composition as any).scenes?.flatMap((s: any) => s.nodes ?? []))
    const known = new Set((fonts.FONT_CATALOG ?? []).map((f: any) => f.family ?? f.name).filter(Boolean))
    const unknown = [...families].filter((f) => !known.has(f))
    return { ok: true as const, composition, summary, unknownFonts: unknown, knownFamilies: [...known] }
  } catch (err) {
    return { ok: false as const, error: String(err).slice(0, 900) }
  }
}

/** Relative path (against the instance directory) used by the UI preview tabs. */
const relToInstance = (instanceDir: string, abs: string) => path.relative(instanceDir, abs).split(path.sep).join("/")

/** Run a command, capture stdout/stderr, tolerate failure (never rejects). */
const runCmd = (cmd: string, args: string[], timeoutMs = 120_000) =>
  Effect.promise(async () => {
    const proc = Bun.spawn([cmd, ...args], { stdout: "pipe", stderr: "pipe" })
    const timer = setTimeout(() => proc.kill(), timeoutMs)
    const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()])
    await proc.exited
    clearTimeout(timer)
    return { code: proc.exitCode, stdout, stderr }
  })

/** Compile, then render or pack. Never rejects — returns a discriminated result. */
const produce = (
  params: {
    cml: string
    css?: string
    js?: string
    filename?: string
    overwrite?: boolean
  },
  instanceDir: string,
  worktreeDir: string,
  mode: "mp4" | "coenx4",
) =>
  Effect.promise(async () => {
    const audit = await compileAndValidateSafe(params.cml, params.css, params.js)
    if (!audit.ok) return { ok: false as const, error: audit.error }
    if (audit.unknownFonts.length > 0) {
      // Hard-fail on unknown families: the bundled catalogue is the only source
      // that renders identically everywhere (no missing-glyph tofu).
      return {
        ok: false as const,
        error: `unknown font families: ${audit.unknownFonts.join(", ")}. Bundled: ${audit.knownFamilies.slice(0, 16).join(", ")}`,
      }
    }
    const safeName = (params.filename ?? "coenx-video")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^[-.]+/, "")
      .slice(0, 80)
    const outputDirectories = await resolveCoenxOutputDirectories(instanceDir, worktreeDir)
    const realRoot = outputDirectories.projectRoot
    const outDir = outputDirectories.outputDirectory
    try {
      if (mode === "mp4") {
        const render = await import("@diveeoi/coenx-video/export")
        const validation = await import("@diveeoi/coenx-video/validation")
        const runtimeComposition = validation.toLegacyRuntimeComposition(audit.composition)
        const outputPath = path.join(outDir, `${safeName}.mp4`)
        const result = await render.renderStandardVideo(runtimeComposition, {
          outputPath,
          projectRoot: realRoot,
          renderer: "native",
          preset: "medium",
        })
        return { ok: true as const, rel: relToInstance(realRoot, result.outputPath), result, audit, mode }
      }
      const container = await import("@diveeoi/coenx-video/container")
      const outputPath = path.join(outDir, `${safeName}.coenx4`)
      const packed = await (container as any).packCoenx({
        composition: audit.composition,
        outputPath,
        projectRoot: realRoot,
        renderer: "canvas",
        overwrite: params.overwrite ?? false,
      })
      return { ok: true as const, rel: relToInstance(realRoot, packed.outputPath), result: packed, audit, mode }
    } catch (err) {
      return { ok: false as const, error: String(err).slice(0, 900) }
    }
  })

const baseOutput = (
  rel: string,
  result: { frames?: number; durationSeconds?: number; width?: number; height?: number; fps?: number; bytes?: number },
  audit: { unknownFonts: string[] },
) =>
  JSON.stringify(
    {
      ok: true,
      outputPath: rel,
      ...(result.frames !== undefined
        ? {
            frames: result.frames,
            durationSeconds: result.durationSeconds,
            width: result.width,
            height: result.height,
            fps: result.fps,
            bytes: result.bytes,
          }
        : { bytes: result.bytes }),
      fontAudit: audit.unknownFonts.length === 0 ? "bundled-families-only" : audit.unknownFonts,
    },
    null,
    2,
  )

// ---------------------------------------------------------------------------
// coenx_video_capabilities
// ---------------------------------------------------------------------------

export const ParametersCapabilities = Schema.Struct({})

export const CoenxVideoCapabilitiesTool = Tool.define(
  "coenx_video_capabilities",
  Effect.gen(function* () {
    return {
      description:
        "Coenx Video capability matrix + environment probe (renderers, nodes, fonts, ffmpeg). Call before authoring. Server-agent workflow: (1) this probe, (2) author CML/JSON using the project Coenx skills, (3) coenx_video_validate, (4) coenx_video_check_frame for representative frames, then (5) coenx_video_export or coenx_video_pack/coenx_video_lesson. This server registry does not expose the session-runner-only preview or reference tools.",
      parameters: ParametersCapabilities,
      execute: (_params: Schema.Schema.Type<typeof ParametersCapabilities>, _ctx: Tool.Context) =>
        Effect.gen(function* () {
          const caps = yield* Effect.promise(() => import("@diveeoi/coenx-video/capabilities"))
          const env = yield* runCmd("sh", [
            "-c",
            "which ffmpeg ffprobe magick convert 2>/dev/null | tr '\\n' ' '; ffmpeg -hide_banner -encoders 2>/dev/null | grep -ciE 'nvenc|vaapi' || true",
          ])
          const lines = env.stdout.trim().split(/\s+/)
          return {
            title: "Coenx Video capabilities",
            metadata: {},
            output: JSON.stringify(
              {
                capabilities: (caps as any).COENX_VIDEO_CAPABILITIES,
                environment: {
                  tools: lines.slice(0, 4).filter(Boolean),
                  hwEncoders: Number(lines[4] ?? 0),
                },
                note: "If hwEncoders is 0, rendering uses software libx264 — keep profiles small and scenes short.",
              },
              null,
              2,
            ),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersCapabilities, Meta>
  }),
)

// ---------------------------------------------------------------------------
// coenx_video_validate
// ---------------------------------------------------------------------------

export const ParametersValidate = Schema.Struct({
  cml: Schema.String.annotate({ description: "Full CML project source (project.cml content)" }),
  css: Schema.optional(Schema.String.annotate({ description: "Optional project.css content" })),
  js: Schema.optional(Schema.String.annotate({ description: "Optional project.js data module content" })),
})

export const CoenxVideoValidateTool = Tool.define(
  "coenx_video_validate",
  Effect.gen(function* () {
    return {
      description:
        "Compile + validate a Coenx CML project (markup/css/js) WITHOUT rendering. Reports composition summary, validation issues and font-fallback audit (unknown families -> recommended bundled fallback). Iterate until zero issues, then use coenx_video_check_frame to inspect representative frames before exporting or packing. Never export an unvalidated composition.",
      parameters: ParametersValidate,
      execute: (params: Schema.Schema.Type<typeof ParametersValidate>, _ctx: Tool.Context) =>
        Effect.gen(function* () {
          const audit = yield* Effect.promise(() => compileAndValidateSafe(params.cml, params.css, params.js))
          if (!audit.ok) {
            return {
              title: "Coenx validation FAILED",
              metadata: { valid: false },
              output: `INVALID: ${audit.error}`,
            }
          }
          return {
            title: "Coenx validation",
            metadata: { valid: true },
            output: JSON.stringify(
              {
                valid: true,
                summary: String(audit.summary).slice(0, 800),
                unknownFonts: audit.unknownFonts,
                fontFallbackHint:
                  audit.unknownFonts.length > 0
                    ? `Replace or add fallbacks — bundled families include: ${audit.knownFamilies.slice(0, 16).join(", ")}`
                    : "all font families are bundled",
              },
              null,
              2,
            ),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersValidate, Meta>
  }),
)

// ---------------------------------------------------------------------------
// coenx_video_export
// ---------------------------------------------------------------------------

export const ParametersExport = Schema.Struct({
  cml: Schema.String.annotate({ description: "Full CML project source" }),
  css: Schema.optional(Schema.String),
  js: Schema.optional(Schema.String),
  filename: Schema.optional(
    Schema.String.annotate({ description: "Output base name (no extension); defaults coenx-video" }),
  ),
  format: Schema.optional(
    Schema.String.annotate({
      description: 'Output format: "coenx4" (interactive container, default) or "mp4" (plain video file).',
    }),
  ),
})

export const CoenxVideoExportTool = Tool.define(
  "coenx_video_export",
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    return {
      description:
        "Render a Coenx CML project with coenx_video_export: format coenx4 (interactive container, default, auto-opens in the Coenx side tab) or mp4 (plain video). Validates first; rejects unbundled fonts. Profiles: low 720p24 fast drafts, balanced 1080p30 default, quality 2160p60 finals. MP4 uses the native Cairo renderer; keep finished pieces at or below 30 seconds at balanced. For style guidance, use .agents/skills/coenx-video-styles and docs/research/motion-graphics. coenx_video_reference belongs to the separate session-runner tool surface and is not registered in this server-agent registry.",
      parameters: ParametersExport,
      execute: (
        params: Schema.Schema.Type<typeof ParametersExport>,
        ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const produced = yield* produce(
            params,
            instance.directory,
            instance.worktree,
            (params as { format?: string }).format === "mp4" ? "mp4" : "coenx4",
          )
          if (!produced.ok) {
            return {
              title: "Render failed",
              metadata: {},
              output: `RENDER-FAILED: ${produced.error}`,
            }
          }
          const outputPath = path.resolve(instance.directory, produced.rel)
          const originalName = path.basename(outputPath)
          const artifact = yield* registerCoenxArtifact(db, path.join(Global.Path.data, "session-artifacts"), {
            sessionID: ctx.sessionID,
            outputPath,
            virtualPath: `/artifacts/${originalName}`,
            sourceTool: "coenx_video_export",
            originalName,
            metadata: { format: produced.mode },
          })
          return {
            title: `Rendered ${originalName}`,
            metadata: {
              outputPath: artifact.virtual_path,
              artifactID: artifact.id,
              mimeType: artifact.mime_type,
              frames: (produced.result as any).frames,
            },
            output: baseOutput(artifact.virtual_path, produced.result as any, produced.audit),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersExport, Meta>
  }),
)

// ---------------------------------------------------------------------------
// coenx_video_pack (and lesson alias)
// ---------------------------------------------------------------------------

export const ParametersPack = Schema.Struct({
  cml: Schema.String.annotate({ description: "Full CML project source" }),
  css: Schema.optional(Schema.String),
  js: Schema.optional(Schema.String),
  filename: Schema.optional(Schema.String),
  overwrite: Schema.optional(
    Schema.Boolean.annotate({
      description: "Replace an existing .coenx4 file after edit permission is granted (default false)",
    }),
  ),
  lesson: Schema.optional(
    Schema.Boolean.annotate({ description: "Mark as a TL lesson container (adds lesson metadata)" }),
  ),
  bookId: Schema.optional(Schema.String.annotate({ description: "Source book id for grounded lessons" })),
  chunkId: Schema.optional(Schema.String.annotate({ description: "Source chunk id for grounded lessons (citations)" })),
})

const packExecute = (kind: "coenx_video_pack" | "coenx_video_lesson") =>
  Effect.gen(function* () {
    return {
      description:
        kind === "coenx_video_lesson"
          ? "Pack a Coenx CML lesson into a self-contained .coenx4 container (embedded media + fonts + player) in renders/<name>.coenx4. Plays in the app CoenX Player tab. Declare interactions (click/timer triggers, set/goto/show/hide actions) so the lesson is playable, and validate before packing."
          : "Pack a Coenx CML project into a self-contained .coenx4 container (embedded media + fonts + standalone player) in renders/<name>.coenx4. Declare interactions (click/timer triggers, set/goto/show/hide actions) and validate before packing; interactive backends support buttons, inputs, selects and bound state.",
      parameters: ParametersPack,
      execute: (
        params: Schema.Schema.Type<typeof ParametersPack>,
        ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const { db } = yield* Database.Service
          const instance = yield* InstanceState.context
          const isLesson = kind === "coenx_video_lesson" || params.lesson === true
          let sourceMeta: Record<string, string> | undefined
          if (isLesson) {
            const store = getRuntime()?.booksStore
            if (!store?.available || !store.db) {
              return {
                title: "Lesson source unavailable",
                metadata: {},
                output: "A grounded lesson cannot be packed because the book library is unavailable.",
              }
            }
            const database = store.db
            const sourceRow = params.chunkId
              ? yield* Effect.promise(() =>
                  database.get<{ id: string; book_id: string }>(
                    "SELECT id, book_id FROM chunks WHERE id = ?",
                    params.chunkId!,
                  ),
                )
              : undefined
            const problem = lessonSourceProblem({
              bookId: params.bookId,
              chunkId: params.chunkId,
              attachedBookIds: attachedBookIds(ctx.extra?.bookIds),
              retrievedChunkIds: getRetrieved(ctx.sessionID),
              chunkBookId: sourceRow?.book_id,
            })
            if (problem) {
              return { title: "Lesson source rejected", metadata: {}, output: `LESSON-SOURCE-REJECTED: ${problem}` }
            }
            sourceMeta = {
              lesson: "true",
              source: "targeted-learning",
              bookId: params.bookId!,
              chunkId: params.chunkId!,
              sourceVerified: "true",
            }
          }
          const safeName = (params.filename ?? "coenx-video")
            .replace(/[^a-zA-Z0-9._-]+/g, "-")
            .replace(/^[-.]+/, "")
            .slice(0, 80)
          const outputDirectories = yield* Effect.promise(() =>
            resolveCoenxOutputDirectories(instance.directory, instance.worktree, false),
          )
          const outputPath = path.join(outputDirectories.outputDirectory, safeName + ".coenx4")
          const permissionPath = path.relative(instance.worktree, outputPath).split(path.sep).join("/")
          yield* assertExternalDirectoryEffect(ctx, outputPath)
          yield* ctx.ask({
            permission: "edit",
            patterns: [permissionPath],
            always: ["*"],
            metadata: { filepath: outputPath, overwrite: params.overwrite === true },
          })
          const produced = yield* produce(
            {
              cml: params.cml,
              css: params.css,
              js: params.js,
              filename: params.filename,
              overwrite: params.overwrite === true,
            },
            instance.directory,
            instance.worktree,
            "coenx4",
          )
          if (!produced.ok) {
            return {
              title: "Pack failed",
              metadata: {},
              output: `PACK-FAILED: ${produced.error}`,
            }
          }
          const originalName = safeName + ".coenx4"
          const artifact = yield* registerCoenxArtifact(db, path.join(Global.Path.data, "session-artifacts"), {
            sessionID: ctx.sessionID,
            outputPath: path.resolve(instance.directory, produced.rel),
            virtualPath: `/artifacts/${originalName}`,
            sourceTool: kind,
            originalName,
            metadata: {
              lesson: isLesson,
              ...(sourceMeta ? { lessonSource: sourceMeta } : {}),
            },
          })
          return {
            title: `Packed ${originalName}`,
            metadata: {
              outputPath: artifact.virtual_path,
              artifactID: artifact.id,
              mimeType: artifact.mime_type,
              lesson: isLesson,
              ...(sourceMeta ? { lessonSource: sourceMeta } : {}),
            },
            output: baseOutput(artifact.virtual_path, produced.result as any, produced.audit),
          }
        }).pipe(Effect.orDie) as Effect.Effect<Tool.ExecuteResult>,
    } satisfies Tool.DefWithoutID<typeof ParametersPack, Meta>
  })

export const CoenxVideoPackTool = Tool.define("coenx_video_pack", packExecute("coenx_video_pack"))
export const CoenxVideoLessonTool = Tool.define("coenx_video_lesson", packExecute("coenx_video_lesson"))

// ---------------------------------------------------------------------------
// coenx_video_make_audio — text-to-speech track for compositions
// ---------------------------------------------------------------------------

export const ParametersMakeAudio = Schema.Struct({
  text: Schema.String.annotate({ description: "Text to speak (up to 4,000 characters)" }),
  filename: Schema.optional(Schema.String),
  overwrite: Schema.optional(
    Schema.Boolean.annotate({
      description: "Replace an existing WAV after edit permission is granted (default false)",
    }),
  ),
})

export const CoenxVideoMakeAudioTool = Tool.define(
  "coenx_video_make_audio",
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    return {
      description:
        "Render a spoken narration WAV through the authenticated local Voice gateway. The server controls the gateway destination; the model cannot supply a URL. Existing WAV files are preserved unless overwrite=true. Returns a saved file path to reference from CML <audio> sources.",
      parameters: ParametersMakeAudio,
      execute: (
        params: Schema.Schema.Type<typeof ParametersMakeAudio>,
        ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const safeName = (params.filename ?? "narration").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 60)
          const outputDirectories = yield* Effect.promise(() =>
            resolveCoenxOutputDirectories(instance.directory, instance.worktree, false),
          )
          const requestedPath = path.join(outputDirectories.outputDirectory, safeName + ".wav")
          const permissionPath = path.relative(instance.worktree, requestedPath).split(path.sep).join("/")

          yield* assertExternalDirectoryEffect(ctx, requestedPath)
          yield* ctx.ask({
            permission: "edit",
            patterns: [permissionPath],
            always: ["*"],
            metadata: {
              filepath: requestedPath,
              overwrite: params.overwrite === true,
              reason: "save generated Coenx narration audio",
            },
          })

          const preparedDirectories = yield* Effect.promise(() =>
            resolveCoenxOutputDirectories(instance.directory, instance.worktree, true),
          )
          const outPath = path.join(preparedDirectories.outputDirectory, safeName + ".wav")
          const relativePath = relToInstance(instance.directory, outPath)

          const res = yield* Effect.promise(async () => {
            try {
              const buf = await VoiceBridge.renderAudio({ text: params.text, signal: ctx.abort })
              return { ok: true as const, buf }
            } catch (err) {
              return { ok: false as const, error: String(err).slice(0, 400) }
            }
          })

          if (!res.ok) {
            return { title: "TTS failed", metadata: {}, output: "TTS-FAILED: " + res.error }
          }

          yield* Effect.promise(async () => {
            await fs.mkdir(path.dirname(outPath), { recursive: true })
            if (params.overwrite !== true) {
              await fs.writeFile(outPath, res.buf, { flag: "wx" })
              return
            }
            const writeRoot = await fs.mkdtemp(path.join(path.dirname(outPath), ".coenx-audio-"))
            try {
              const temporaryPath = path.join(writeRoot, "narration.wav")
              await fs.writeFile(temporaryPath, res.buf, { flag: "wx" })
              await fs.rename(temporaryPath, outPath)
            } finally {
              await fs.rm(writeRoot, { recursive: true, force: true })
            }
          })
          const originalName = path.basename(outPath)
          const artifact = yield* registerCoenxArtifact(db, path.join(Global.Path.data, "session-artifacts"), {
            sessionID: ctx.sessionID,
            outputPath: outPath,
            virtualPath: `/artifacts/${originalName}`,
            sourceTool: "coenx_video_make_audio",
            originalName,
            metadata: { purpose: "generated-narration" },
          })
          return {
            title: "Audio " + originalName,
            metadata: {
              audioPath: relativePath,
              artifactID: artifact.id,
              virtualPath: artifact.virtual_path,
              mimeType: artifact.mime_type,
              bytes: res.buf.byteLength,
            },
            output: JSON.stringify({
              ok: true,
              audioPath: relativePath,
              artifactID: artifact.id,
              virtualPath: artifact.virtual_path,
              bytes: res.buf.byteLength,
            }),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersMakeAudio, Meta>
  }),
)

// ---------------------------------------------------------------------------
// checks — frame / video / audio / verify
// ---------------------------------------------------------------------------

const probeSafe = (file: string) =>
  Effect.promise(async () => {
    try {
      const proc = Bun.spawn(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
        {
          stdout: "pipe",
          stderr: "pipe",
        },
      )
      const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()])
      await proc.exited
      if (proc.exitCode !== 0) throw new Error("ffprobe failed: " + err.slice(0, 300))
      return { ok: true as const, data: JSON.parse(out) as any }
    } catch (error) {
      return { ok: false as const, error: String(error).slice(0, 300) }
    }
  })

export const ParametersCheckFrame = Schema.Struct({
  path: Schema.String.annotate({
    description: "Video file relative to the active project, or an absolute path inside that project",
  }),
  frame: Schema.optional(Schema.Number.annotate({ description: "Frame number to inspect (default: middle frame)" })),
})

export const CoenxVideoCheckFrameTool = Tool.define(
  "coenx_video_check_frame",
  Effect.gen(function* () {
    return {
      description:
        "Extract and inspect ONE frame of a rendered video: non-blank luma/saturation checks + per-frame verdict (frame-by-frame QA).",
      parameters: ParametersCheckFrame,
      execute: (
        params: Schema.Schema.Type<typeof ParametersCheckFrame>,
        _ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const abs = yield* Effect.promise(() =>
            resolveCoenxInputPath(instance.directory, instance.worktree, params.path),
          )
          if (!existsSync(abs)) return { title: "Missing file", metadata: {}, output: `file not found: ${params.path}` }
          const info = yield* probeSafe(abs)
          if (!info.ok) return { title: "probe failed", metadata: {}, output: info.error }
          const v = info.data.streams?.find((s: any) => s.codec_type === "video")
          const totalFrames = Number(v?.nb_frames ?? 0)
          const fps = Number(v?.r_frame_rate?.split("/")[0] ?? 25) / (Number(v?.r_frame_rate?.split("/")[1] ?? 1) || 1)
          const frame = params.frame ?? (totalFrames > 2 ? Math.floor(totalFrames / 2) : 0)
          const ts = fps > 0 ? frame / fps : 0
          const stat = yield* runCmd("ffmpeg", [
            "-v",
            "error",
            "-ss",
            String(ts),
            "-i",
            abs,
            "-frames:v",
            "1",
            "-vf",
            "signalstats,metadata=print:file=-",
            "-f",
            "null",
            "-",
          ])
          const yavg = /YAVG=([0-9.]+)/.exec(stat.stdout)?.[1]
          const savg = /SATAVG=([0-9.]+)/.exec(stat.stdout)?.[1]
          const luma = Number(yavg ?? "0")
          const sat = Number(savg ?? "0")
          const verdict =
            luma < 2
              ? "BLANK (black frame)"
              : luma > 253
                ? "BLANK (white frame)"
                : sat < 1
                  ? "SUSPECT (no color)"
                  : "OK"
          return {
            title: `Frame ${frame}`,
            metadata: { frame, verdict, luma, sat },
            output: JSON.stringify(
              { frame, timeSeconds: Number(ts.toFixed(3)), lumaAvg: luma, satAvg: sat, verdict },
              null,
              2,
            ),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersCheckFrame, Meta>
  }),
)

export const ParametersCheckVideo = Schema.Struct({
  path: Schema.String.annotate({
    description: "Project-relative video path or an absolute path inside the active project.",
  }),
  sampleEverySeconds: Schema.optional(
    Schema.Number.annotate({ description: "Black/blank detection sampling window (default 2s)" }),
  ),
})

export const CoenxVideoCheckVideoTool = Tool.define(
  "coenx_video_check_video",
  Effect.gen(function* () {
    return {
      description:
        "Verify a rendered video: streams, duration, fps, resolution, black/blank segments (blackdetect), frozen frames (freezedetect). Returns a verdict.",
      parameters: ParametersCheckVideo,
      execute: (
        params: Schema.Schema.Type<typeof ParametersCheckVideo>,
        _ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const abs = yield* Effect.promise(() =>
            resolveCoenxInputPath(instance.directory, instance.worktree, params.path),
          )
          if (!existsSync(abs)) return { title: "Missing file", metadata: {}, output: `file not found: ${params.path}` }
          const info = yield* probeSafe(abs)
          if (!info.ok) return { title: "probe failed", metadata: {}, output: info.error }
          const fmt = info.data.format ?? {}
          const v = info.data.streams?.find((s: any) => s.codec_type === "video") ?? {}
          const win = params.sampleEverySeconds ?? 2
          const detect = yield* runCmd("ffmpeg", [
            "-v",
            "info",
            "-i",
            abs,
            "-vf",
            `blackdetect=d=${win}:pix_th=0.02,freezedetect=n=0.003:d=${win}`,
            "-an",
            "-f",
            "null",
            "-",
          ])
          const blacks = [...detect.stderr.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)].map(
            (m) => `[${Number(m[1]).toFixed(1)}-${Number(m[2]).toFixed(1)}s]`,
          )
          const freezes = [...detect.stderr.matchAll(/freeze_start:\s*([\d.]+)/g)].map(
            (m) => `${Number(m[1]).toFixed(1)}s`,
          )
          const duration = Number(fmt.duration ?? 0)
          const verdict =
            (duration > 0.4 && blacks.length === 0 && freezes.length === 0 && Number(v.nb_frames ?? 0) > 8) ||
            (duration > 0 && duration <= 0.4 && blacks.length === 0)
              ? "OK"
              : "ISSUES"
          return {
            title: `Video check ${path.basename(abs)}`,
            metadata: { verdict, duration, blacks: blacks.length, freezes: freezes.length },
            output: JSON.stringify(
              {
                verdict,
                durationSeconds: Number(duration.toFixed(2)),
                fps: v.r_frame_rate,
                resolution: `${v.width}x${v.height}`,
                codec: v.codec_name,
                frames: v.nb_frames,
                bytes: Number(fmt.size ?? 0),
                blackSegments: blacks,
                freezes,
              },
              null,
              2,
            ),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersCheckVideo, Meta>
  }),
)

export const ParametersCheckAudio = Schema.Struct({
  path: Schema.String.annotate({
    description: "Project-relative audio/video path or an absolute path inside the active project.",
  }),
})

export const CoenxVideoCheckAudioTool = Tool.define(
  "coenx_video_check_audio",
  Effect.gen(function* () {
    return {
      description:
        "Verify an audio track (standalone or inside a video): stream presence, duration, mean/max volume, silence verdict.",
      parameters: ParametersCheckAudio,
      execute: (
        params: Schema.Schema.Type<typeof ParametersCheckAudio>,
        _ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const abs = yield* Effect.promise(() =>
            resolveCoenxInputPath(instance.directory, instance.worktree, params.path),
          )
          if (!existsSync(abs)) return { title: "Missing file", metadata: {}, output: `file not found: ${params.path}` }
          const info = yield* probeSafe(abs)
          if (!info.ok) return { title: "probe failed", metadata: {}, output: info.error }
          const a = info.data.streams?.find((s: any) => s.codec_type === "audio")
          if (!a)
            return {
              title: "No audio stream",
              metadata: { hasAudio: false },
              output: JSON.stringify({ hasAudio: false }, null, 2),
            }
          const vol = yield* runCmd("ffmpeg", [
            "-v",
            "info",
            "-i",
            abs,
            "-af",
            "volumedetect",
            "-vn",
            "-f",
            "null",
            "-",
          ])
          const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(vol.stderr)?.[1]
          const max = /max_volume:\s*(-?[\d.]+) dB/.exec(vol.stderr)?.[1]
          const meanDb = Number(mean ?? "-99")
          const maxDb = Number(max ?? "-99")
          const verdict = maxDb < -58 ? "SILENT" : meanDb < -45 ? "VERY_QUIET" : "OK"
          return {
            title: `Audio check ${path.basename(abs)}`,
            metadata: { verdict, meanDb, maxDb },
            output: JSON.stringify(
              {
                verdict,
                codec: a.codec_name,
                sampleRate: a.sample_rate,
                channels: a.channels,
                durationSeconds: Number(Number(a.duration ?? info.data.format?.duration ?? 0).toFixed(2)),
                meanVolumeDb: meanDb,
                maxVolumeDb: maxDb,
              },
              null,
              2,
            ),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersCheckAudio, Meta>
  }),
)

export const ParametersVerify = Schema.Struct({
  path: Schema.String.annotate({
    description: "Project-relative artifact path or an absolute path inside the active project.",
  }),
})

export const CoenxVideoVerifyTool = Tool.define(
  "coenx_video_verify",
  Effect.gen(function* () {
    return {
      description:
        "Full pipeline verification of a render/container: file integrity, streams, frame spot-checks, audio checks, and (for .coenx4) container manifest validation. One consolidated verdict.",
      parameters: ParametersVerify,
      execute: (
        params: Schema.Schema.Type<typeof ParametersVerify>,
        _ctx: Tool.Context,
      ): Effect.Effect<Tool.ExecuteResult> =>
        Effect.gen(function* () {
          const instance = yield* InstanceState.context
          const abs = yield* Effect.promise(() =>
            resolveCoenxInputPath(instance.directory, instance.worktree, params.path),
          )
          if (!existsSync(abs)) return { title: "Missing file", metadata: {}, output: `file not found: ${params.path}` }
          const results: Record<string, unknown> = {}
          let ok = true
          let verificationPending = false

          if (/\.coenx4$/i.test(abs)) {
            const container = yield* Effect.promise(() => validateCoenxContainerForVerification(abs))
            if (container.ok) {
              results.container = {
                validation: container.validated,
                artifactSha256: container.artifactSha256,
                sourceSha256: container.sourceSha256,
              }
              results.artifactSha256 = container.artifactSha256
              results.sourceSha256 = container.sourceSha256
              const verification = resolveCoenxVerificationState({
                artifactHash: typeof container.artifactSha256 === "string",
                sourceHash: typeof container.sourceSha256 === "string",
                containerStructure: true,
                engineVersions: false,
                capabilities: false,
                testEvidence: false,
                runtimePlayback: false,
                appPreview: false,
              })
              results.verification = verification
              verificationPending = verification.status === "VERIFYING"
            } else {
              results.container = `INVALID: ${container.error}`
              ok = false
            }
          } else {
            const info = yield* probeSafe(abs)
            if (!info.ok) {
              ok = false
              results.probe = info.error
            } else {
              const v = info.data.streams?.find((s: any) => s.codec_type === "video")
              const a = info.data.streams?.find((s: any) => s.codec_type === "audio")
              results.streams = {
                video: v?.codec_name ?? null,
                audio: a?.codec_name ?? null,
                duration: info.data.format?.duration,
              }
              if (!v) ok = false
              const midFrame = yield* runCmd("ffmpeg", [
                "-v",
                "error",
                "-ss",
                String(Number(info.data.format?.duration ?? 1) / 2),
                "-i",
                abs,
                "-frames:v",
                "1",
                "-vf",
                "signalstats,metadata=print:file=-",
                "-f",
                "null",
                "-",
              ])
              const luma = Number(/YAVG=([0-9.]+)/.exec(midFrame.stdout)?.[1] ?? "0")
              results.midFrameLuma = luma
              if (luma < 2 || luma > 253) ok = false
              if (a) {
                const vol = yield* runCmd("ffmpeg", [
                  "-v",
                  "info",
                  "-i",
                  abs,
                  "-af",
                  "volumedetect",
                  "-vn",
                  "-f",
                  "null",
                  "-",
                ])
                const maxDb = Number(/max_volume:\s*(-?[\d.]+) dB/.exec(vol.stderr)?.[1] ?? "-99")
                results.audioMaxDb = maxDb
                if (maxDb < -58) results.audio = "silent-track"
              }
            }
          }

          results.sizeBytes = statSync(abs).size
          const verdict = !ok ? "VERIFICATION-FAILED" : verificationPending ? "VERIFYING" : "VERIFIED-OK"
          return {
            title: `Verify ${path.basename(abs)}`,
            metadata: {
              verdict,
              ...(typeof results.artifactSha256 === "string" ? { artifactSha256: results.artifactSha256 } : {}),
              ...(typeof results.sourceSha256 === "string" ? { sourceSha256: results.sourceSha256 } : {}),
            },
            output: JSON.stringify({ verdict, ...results }, null, 2),
          }
        }).pipe(Effect.orDie),
    } satisfies Tool.DefWithoutID<typeof ParametersVerify, Meta>
  }),
)

export const COENX_TOOLS = [
  CoenxVideoCapabilitiesTool,
  CoenxVideoValidateTool,
  CoenxVideoExportTool,
  CoenxVideoPackTool,
  CoenxVideoLessonTool,
  CoenxVideoMakeAudioTool,
  CoenxVideoCheckFrameTool,
  CoenxVideoCheckVideoTool,
  CoenxVideoCheckAudioTool,
  CoenxVideoVerifyTool,
  CoenxSandboxExecTool,
] as const
