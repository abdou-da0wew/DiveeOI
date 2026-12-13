import { LayerNode } from "@diveeoi/db/effect/layer-node"
import {
  defaultLayer as AdaptiveResourceDefaultLayer,
  makeAdaptiveSemaphore,
  sharedAdaptive,
} from "@diveeoi/db/adaptive"
import { httpClient } from "@diveeoi/db/effect/layer-node-platform"
import { LogLevel } from "effect"
import { Ripgrep } from "@diveeoi/db/ripgrep"
import { Anchor } from "@/anchor/anchor"
import { DbExportTool } from "./db-export"
import { Session } from "@/session/session"
import { AgentTask } from "@/task/task"
import { QuestionTool } from "./question"
import { ShellTool } from "./shell"
import { EditTool } from "./edit"
import { GlobTool } from "./glob"
import { GrepTool } from "./grep"
import { ReadTool } from "./read"
import { TaskTool } from "./task"
import { TaskControlTool, TaskCreateTool, TaskListTool, TaskLogsTool, TaskStatusTool } from "./tasks"
import { Database } from "@diveeoi/db/database/database"
import { Global } from "@diveeoi/db/global"
import { TodoWriteTool } from "./todo"
import { WebFetchTool } from "./webfetch"
import { WriteTool } from "./write"
import { InvalidTool } from "./invalid"
import {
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
} from "./coenx-video"
import { CoenxSandboxExecTool } from "./coenx-sandbox"
import { RichUITool } from "./rich-ui"

import * as Tool from "./tool"
import { Config } from "@/config/config"
import { type ToolContext as PluginToolContext, type ToolDefinition } from "@diveeoi/plugin"
import type { JSONSchema7, JSONSchema7Definition } from "@ai-sdk/provider"
import { Schema } from "effect"
import z from "zod"
import { Plugin } from "../plugin"
import { Provider } from "@/provider/provider"

import { WebSearchTool } from "./websearch"
import { getCtx7Defs } from "@/setup/ctx7"
import { Features } from "@/features"
import { Memory } from "@diveeoi/memory"
import { SessionMemoryIntegration } from "@/session/memory"
import { MemoryScheduler } from "@/session/memory-scheduler"

import * as Truncate from "./truncate"

import { Glob } from "@diveeoi/db/util/glob"
import path from "path"
import { pathToFileURL } from "url"
import { Effect, Layer, Context, Semaphore } from "effect"
import { FetchHttpClient, HttpClient } from "effect/unstable/http"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { CrossSpawnSpawner } from "@diveeoi/db/cross-spawn-spawner"
import { Format } from "../format"
import { InstanceState } from "@/effect/instance-state"
import { EffectBridge } from "@/effect/bridge"
import { Question } from "../question"
import { Todo } from "../session/todo"
import { LSP } from "@/lsp/lsp"
import { Instruction } from "../session/instruction"
import { FSUtil } from "@diveeoi/db/fs-util"
import { RemoteFS } from "@/ssh-client/remote-fs"
import { RemoteSession } from "@/ssh-client"
import { EventV2Bridge } from "@/event-v2-bridge"
import { Agent } from "../agent/agent"
import { Skill } from "../skill"
import { Permission } from "@/permission"
import { BackgroundJob } from "@/background/job"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { ProviderV2 } from "@diveeoi/db/provider"
import { ModelV2 } from "@diveeoi/db/model"

export function webSearchEnabled(providerID: ProviderV2.ID, flags = { exa: false, parallel: false }) {
  return providerID === ProviderV2.ID.opencode || flags.exa || flags.parallel
}

type TaskDef = Tool.InferDef<typeof TaskTool>
type ReadDef = Tool.InferDef<typeof ReadTool>

type State = {
  custom: Tool.Def[]
  builtin: Tool.Def[]
  lazy: Array<{ init: Effect.Effect<Tool.Def> }>
  task: TaskDef
  read: ReadDef
}

export interface Interface {
  readonly ids: () => Effect.Effect<string[]>
  readonly all: () => Effect.Effect<Tool.Def[]>
  readonly named: () => Effect.Effect<{ task: TaskDef; read: ReadDef }>
  readonly tools: (model: {
    providerID: ProviderV2.ID
    modelID: ModelV2.ID
    agent: Agent.Info
  }) => Effect.Effect<Tool.Def[]>
}

export class Service extends Context.Service<Service, Interface>()("@diveeoi/ToolRegistry") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const config = yield* Config.Service
    const plugin = yield* Plugin.Service
    const agents = yield* Agent.Service
    const truncate = yield* Truncate.Service
    const flags = yield* RuntimeFlags.Service
    const adaptive = yield* sharedAdaptive
    const toolSemaphore = yield* makeAdaptiveSemaphore(adaptive, (targets) => targets.maxToolConcurrency)

    const invalid = yield* InvalidTool
    const task = yield* TaskTool
    const read = yield* ReadTool
    const question = yield* QuestionTool
    const todo = yield* TodoWriteTool
    const taskCreate = yield* TaskCreateTool
    const taskList = yield* TaskListTool
    const taskStatus = yield* TaskStatusTool
    const taskLogs = yield* TaskLogsTool
    const taskControl = yield* TaskControlTool
    const webfetch = yield* WebFetchTool
    const websearch = yield* WebSearchTool
    const dbexport = yield* DbExportTool
    const coenxCaps = yield* Tool.init(yield* CoenxVideoCapabilitiesTool)
    const coenxValidate = yield* Tool.init(yield* CoenxVideoValidateTool)
    const coenxExport = yield* Tool.init(yield* CoenxVideoExportTool)
    const coenxPack = yield* Tool.init(yield* CoenxVideoPackTool)
    const coenxLesson = yield* Tool.init(yield* CoenxVideoLessonTool)
    const coenxMakeAudio = yield* Tool.init(yield* CoenxVideoMakeAudioTool)
    const coenxCheckFrame = yield* Tool.init(yield* CoenxVideoCheckFrameTool)
    const coenxCheckVideo = yield* Tool.init(yield* CoenxVideoCheckVideoTool)
    const coenxCheckAudio = yield* Tool.init(yield* CoenxVideoCheckAudioTool)
    const coenxVerify = yield* Tool.init(yield* CoenxVideoVerifyTool)
    const coenxSandboxExec = yield* Tool.init(yield* CoenxSandboxExecTool)
    const shell = yield* ShellTool
    const globtool = yield* GlobTool
    const writetool = yield* WriteTool
    const edit = yield* EditTool
    const greptool = yield* GrepTool
    const richUI = yield* RichUITool
    const agent = yield* Agent.Service

    // Memory tools — dynamically imported so a disabled memory feature never
    // loads the tool wrappers or the @diveeoi/memory package at all.
    const memoryTools: Tool.Def[] = !Features.flags.memory
      ? []
      : yield* Effect.gen(function* () {
          const MemoryTools = yield* Effect.promise(() => import("./memory"))
          const infos = yield* Effect.all({
            retrieve: MemoryTools.MemoryRetrieveTool,
            create: MemoryTools.MemoryCreateTool,
            update: MemoryTools.MemoryUpdateTool,
            delete: MemoryTools.MemoryDeleteTool,
            link: MemoryTools.MemoryLinkTool,
            consolidate: MemoryTools.MemoryConsolidateTool,
            stats: MemoryTools.MemoryStatsTool,
            toggle: MemoryTools.MemoryToggleTool,
          })
          const tools = yield* Effect.all({
            retrieve: Tool.init(infos.retrieve),
            create: Tool.init(infos.create),
            update: Tool.init(infos.update),
            delete: Tool.init(infos.delete),
            link: Tool.init(infos.link),
            consolidate: Tool.init(infos.consolidate),
            stats: Tool.init(infos.stats),
            toggle: Tool.init(infos.toggle),
          })
          return [
            tools.retrieve,
            tools.create,
            tools.update,
            tools.delete,
            tools.link,
            tools.consolidate,
            tools.stats,
            tools.toggle,
          ]
        })

    // Anchor tools — likewise dynamically imported so a disabled anchor feature never loads
    // the tool wrappers or pulls in the anchor service.
    const anchorTools: Tool.Def[] = !Features.flags.anchor
      ? []
      : yield* Effect.gen(function* () {
          const AnchorTools = yield* Effect.promise(() => import("./anchor"))
          const infos = yield* Effect.all({
            search: AnchorTools.SearchMemoryTool,
            recall: AnchorTools.RecallContextTool,
            edit: AnchorTools.AnchorEditTool,
          })
          const tools = yield* Effect.all({
            search: Tool.init(infos.search),
            recall: Tool.init(infos.recall),
            edit: Tool.init(infos.edit),
          })
          return [tools.search, tools.recall, tools.edit]
        })

    const ctx7Defs = yield* getCtx7Defs().pipe(Effect.catch(() => Effect.succeed([] as Tool.Def[])))

    const state = yield* InstanceState.make<State>(
      Effect.fn("ToolRegistry.state")(function* (ctx) {
        const custom: Tool.Def[] = []

        function fromPlugin(id: string, def: ToolDefinition): Tool.Def {
          // Plugin tools still expose Zod args publicly; keep that compatibility
          // boxed at the registry boundary and give the LLM the original JSON Schema.
          // Normalize missing args to `{}` once — pre-1.14.49 the code was
          // `z.object(def.args)` and Zod silently tolerated undefined (#27451, #27630).
          const args = def.args ?? {}
          const entries = Object.entries(args)
          const allZod = entries.every((entry) => isZodType(entry[1]))
          const zodParams = allZod ? z.object(args) : undefined
          const jsonSchema = zodParams ? zodJsonSchema(zodParams) : legacyJsonSchema(entries)
          const parameters = zodParams
            ? Schema.declare<unknown>((u): u is unknown => zodParams.safeParse(u).success)
            : Schema.Unknown
          return {
            id,
            parameters,
            jsonSchema,
            description: def.description,
            execute: (args, toolCtx) =>
              Effect.gen(function* () {
                // Bridge the host's Effect-based `ask` into a Promise-returning
                // function for the plugin to make sure context persists
                const bridge = yield* EffectBridge.make()
                const pluginCtx: PluginToolContext = {
                  ...toolCtx,
                  ask: (req) => bridge.promise(toolCtx.ask(req)),
                  directory: ctx.directory,
                  worktree: ctx.worktree,
                }
                const result = yield* toolSemaphore.withPermit(
                  Effect.promise(() => def.execute(args as any, pluginCtx)),
                )
                const output = typeof result === "string" ? result : result.output
                const metadata = typeof result === "string" ? {} : (result.metadata ?? {})
                const attachments = typeof result === "string" ? undefined : result.attachments
                const info = yield* agent.get(toolCtx.agent)
                const out = yield* truncate.output(output, {}, info)
                return {
                  title: typeof result === "string" ? "" : (result.title ?? ""),
                  output: out.truncated ? out.content : output,
                  attachments,
                  metadata: {
                    ...metadata,
                    truncated: out.truncated,
                    ...(out.truncated && { outputPath: out.outputPath }),
                  },
                }
              }).pipe(
                Effect.withSpan("Tool.execute", {
                  attributes: {
                    "tool.name": id,
                    "session.id": toolCtx.sessionID,
                    "message.id": toolCtx.messageID,
                    ...(toolCtx.callID ? { "tool.call_id": toolCtx.callID } : {}),
                  },
                }),
              ),
          }
        }

        const dirs = yield* config.directories()
        const matches = dirs.flatMap((dir) =>
          Glob.scanSync("{tool,tools}/*.{js,ts}", { cwd: dir, absolute: true, dot: true, symlink: true }),
        )
        if (matches.length) yield* config.waitForDependencies()
        for (const match of matches) {
          const namespace = path.basename(match, path.extname(match))
          // `match` is an absolute filesystem path from `Glob.scanSync(..., { absolute: true })`.
          // Import it as `file://` so Node on Windows accepts the dynamic import.
          const mod = yield* Effect.promise(() => import(pathToFileURL(match).href))
          for (const [id, def] of Object.entries(mod)) {
            if (!isPluginTool(def)) continue
            custom.push(fromPlugin(id === "default" ? namespace : `${namespace}_${id}`, def))
          }
        }

        const plugins = yield* plugin.list()
        for (const p of plugins) {
          for (const [id, def] of Object.entries(p.tool ?? {})) {
            custom.push(fromPlugin(id, def))
          }
        }

        yield* config.get()
        const questionEnabled = ["app", "cli", "desktop"].includes(flags.client) || flags.enableQuestionTool

        const tool = yield* Effect.all({
          invalid: Tool.init(invalid),
          shell: Tool.init(shell),
          read: Tool.init(read),
          glob: Tool.init(globtool),
          grep: Tool.init(greptool),
          edit: Tool.init(edit),
          write: Tool.init(writetool),
          task: Tool.init(task),
          fetch: Tool.init(webfetch),
          todo: Tool.init(todo),
          search: Tool.init(websearch),
          question: Tool.init(question),
          export: Tool.init(dbexport),
          taskCreate: Tool.init(taskCreate),
          taskList: Tool.init(taskList),
          taskStatus: Tool.init(taskStatus),
          richUI: Tool.init(richUI),
          taskLogs: Tool.init(taskLogs),
          taskControl: Tool.init(taskControl),
        })

        const builtin: Tool.Def[] = [
          tool.invalid,
          ...(questionEnabled ? [tool.question] : []),
          tool.shell,
          tool.read,
          tool.glob,
          tool.grep,
          tool.edit,
          tool.write,
          tool.task,
          tool.fetch,
          tool.todo,
          tool.search,
          tool.export,
          coenxCaps,
          coenxValidate,
          coenxExport,
          coenxPack,
          coenxLesson,
          coenxMakeAudio,
          coenxCheckFrame,
          coenxCheckVideo,
          coenxCheckAudio,
          coenxVerify,
          coenxSandboxExec,
          // Background task management - the agent can create, inspect and steer the
          // tasks the user schedules.
          tool.taskCreate,
          tool.taskList,
          tool.taskStatus,
          tool.richUI,
          tool.taskLogs,
          tool.taskControl,
          // Memory tools (empty when the memory feature is disabled)
          ...memoryTools,
          ...anchorTools,
          ...ctx7Defs,
          // P6 machine tools are registered as lazy tools below — they
          // resolve ChildProcessSpawner/FSUtil/Ripgrep at init and would
          // widen the state-initializer R type if eagerly loaded here.
        ]
        const taskDef: TaskDef = tool.task
        const readDef: ReadDef = tool.read
        const lazy: Array<{ init: Effect.Effect<Tool.Def> }> = [
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./skill"))
              const info = yield* mod.SkillTool as Effect.Effect<Tool.Info>
              return yield* Tool.init(info)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./apply_patch"))
              const info = yield* mod.ApplyPatchTool as Effect.Effect<Tool.Info>
              return yield* Tool.init(info)
            }),
          },
          // P6 machine tools — lazy-loaded so the ChildProcessSpawner /
          // FSUtil / Ripgrep service deps stay scoped to each tool's init
          // and don't widen the registry's state-initializer R type.
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/notify"))
              return yield* Tool.init(yield* mod.NotifyTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/system-info"))
              return yield* Tool.init(yield* mod.SystemInfoTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/list-processes"))
              return yield* Tool.init(yield* mod.ListProcessesTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/kill-process"))
              return yield* Tool.init(yield* mod.KillProcessTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/http-request"))
              return yield* Tool.init(yield* mod.HttpRequestTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/screenshot"))
              return yield* Tool.init(yield* mod.ScreenshotTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/clipboard"))
              return yield* Tool.init(yield* mod.ClipboardReadTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/clipboard"))
              return yield* Tool.init(yield* mod.ClipboardWriteTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/watch-file"))
              return yield* Tool.init(yield* mod.WatchFileTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/open-url"))
              return yield* Tool.init(yield* mod.OpenUrlTool as Effect.Effect<Tool.Info>)
            }),
          },
          {
            init: Effect.gen(function* () {
              const mod: any = yield* Effect.promise(() => import("./machine/glob-search"))
              return yield* Tool.init(yield* mod.GlobSearchTool as Effect.Effect<Tool.Info>)
            }),
          },
        ]
          .concat(
            flags.experimentalLspTool
              ? [
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./lsp"))
                      const info = yield* mod.LspTool as Effect.Effect<Tool.Info>
                      return yield* Tool.init(info)
                    }),
                  },
                ]
              : [],
          )
          .concat(
            flags.experimentalPlanMode && flags.client === "cli"
              ? [
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./plan"))
                      const info = yield* mod.PlanExitTool as Effect.Effect<Tool.Info>
                      return yield* Tool.init(info)
                    }),
                  },
                ]
              : [],
          )
          .concat(
            // Targeted Learning book tools — lazy-loaded so @diveeoi/learning
            // stays scoped to each tool's init. Only loaded when the
            // learning feature flag is on.
            Features.flags.learning
              ? [
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/book-outline"))
                      return yield* Tool.init(yield* mod.BookOutlineTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/book-search"))
                      return yield* Tool.init(yield* mod.BookSearchTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/book-read-section"))
                      return yield* Tool.init(yield* mod.BookReadSectionTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/book-find-term"))
                      return yield* Tool.init(yield* mod.BookFindTermTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/create-exam"))
                      return yield* Tool.init(yield* mod.CreateExamTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/grade-exam"))
                      return yield* Tool.init(yield* mod.GradeExamTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/review-exam"))
                      return yield* Tool.init(yield* mod.ReviewExamTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/export-exam"))
                      return yield* Tool.init(yield* mod.ExportExamTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/memory-tools"))
                      return yield* Tool.init(yield* mod.StudentMemoryReadTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/memory-tools"))
                      return yield* Tool.init(yield* mod.StudentMemoryWriteTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/memory-tools"))
                      return yield* Tool.init(yield* mod.BookNoteReadTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                  {
                    init: Effect.gen(function* () {
                      const mod: any = yield* Effect.promise(() => import("./learning/memory-tools"))
                      return yield* Tool.init(yield* mod.BookNoteWriteTool as Effect.Effect<Tool.Info>)
                    }),
                  },
                ]
              : [],
          )

        return {
          custom,
          builtin,
          task: taskDef,
          read: readDef,
          lazy,
        }
      }),
    )

    const resolveLazy = yield* Effect.cached(
      Effect.gen(function* () {
        const s = yield* InstanceState.get(state)
        if (s.lazy.length === 0) return [] as Tool.Def[]
        return yield* Effect.all(s.lazy.map((l: { init: Effect.Effect<Tool.Def> }) => l.init))
      }),
    )

    const all: Interface["all"] = Effect.fn("ToolRegistry.all")(function* () {
      const s = yield* InstanceState.get(state)
      return [...s.builtin, ...(yield* resolveLazy), ...s.custom] as Tool.Def[]
    })

    const ids: Interface["ids"] = Effect.fn("ToolRegistry.ids")(function* () {
      return (yield* all()).map((tool) => tool.id)
    })

    const describeTask = Effect.fn("ToolRegistry.describeTask")(function* (agent: Agent.Info) {
      const items = (yield* agents.list()).filter((item) => item.mode !== "primary")
      const filtered = items.filter(
        (item) => Permission.evaluate("task", item.name, agent.permission).action !== "deny",
      )
      const list = filtered.toSorted((a, b) => a.name.localeCompare(b.name))
      const description = list
        .map(
          (item) =>
            `- ${item.name}: ${item.description ?? "This subagent should only be called manually by the user."}`,
        )
        .join("\n")
      return ["Available agent types and the tools they have access to:", description].join("\n")
    })

    const tools: Interface["tools"] = Effect.fn("ToolRegistry.tools")(function* (input) {
      const filtered = (yield* all()).filter((tool) => {
        if (tool.id === WebSearchTool.id) {
          return webSearchEnabled(input.providerID, { exa: flags.enableExa, parallel: flags.enableParallel })
        }

        const usePatch =
          input.modelID.includes("gpt-") && !input.modelID.includes("oss") && !input.modelID.includes("gpt-4")
        if (tool.id === "apply_patch") return usePatch
        if (tool.id === EditTool.id || tool.id === WriteTool.id) return !usePatch

        return true
      })

      return yield* Effect.forEach(
        filtered,
        Effect.fnUntraced(function* (tool: Tool.Def) {
          const output = {
            description: tool.description,
            parameters: tool.parameters,
            jsonSchema: tool.jsonSchema,
          }
          yield* plugin.trigger("tool.definition", { toolID: tool.id }, output)
          const jsonSchema =
            output.parameters === tool.parameters || output.jsonSchema !== tool.jsonSchema
              ? output.jsonSchema
              : undefined
          return {
            id: tool.id,
            description: [output.description, tool.id === TaskTool.id ? yield* describeTask(input.agent) : undefined]
              .filter(Boolean)
              .join("\n"),
            parameters: output.parameters,
            jsonSchema,
            execute: tool.execute,
            formatValidationError: tool.formatValidationError,
          }
        }),
        { concurrency: "unbounded" },
      )
    })

    const named: Interface["named"] = Effect.fn("ToolRegistry.named")(function* () {
      const s = yield* InstanceState.get(state)
      return { task: s.task, read: s.read }
    })

    return Service.of({ ids, all, named, tools })
  }),
)

export const defaultLayer = Layer.suspend(() =>
  layer
    .pipe(
      Layer.provide(Config.defaultLayer),
      Layer.provide(Plugin.defaultLayer),
      Layer.provide(Question.defaultLayer),
      Layer.provide(Todo.defaultLayer),
      Layer.provide(Skill.defaultLayer),
      Layer.provide(Agent.defaultLayer),
      Layer.provide(Session.defaultLayer),
      Layer.provide(BackgroundJob.defaultLayer),
      Layer.provide(Provider.defaultLayer),
      Layer.provide(LSP.defaultLayer),
      Layer.provide(Instruction.defaultLayer),
      Layer.provide(RemoteFS.defaultLayer),
      Layer.provide(EventV2Bridge.defaultLayer),
      Layer.provide(FetchHttpClient.layer),
      Layer.provide(Format.defaultLayer),
      Layer.provide(CrossSpawnSpawner.defaultLayer),
      Layer.provide(Truncate.defaultLayer),
      Layer.provide(AdaptiveResourceDefaultLayer),
      // The background task tools read and write tasks.
      Layer.provide(AgentTask.defaultLayer),
    )
    .pipe(
      Layer.provide(Database.defaultLayer),
      Layer.provide(RuntimeFlags.defaultLayer),
      // The memory graph only builds when the feature is enabled; the
      // integration and scheduler layers degrade to no-op stubs on their own.
      Layer.provide(Features.flags.memory ? Memory.defaultLayer : Layer.empty),
      Layer.provide(SessionMemoryIntegration.defaultLayer),
      Layer.provide(MemoryScheduler.defaultLayer),
      // Same for anchors: no Anchor service is constructed when the feature is off.
      Layer.provide(Features.flags.anchor ? Anchor.defaultLayer : Layer.empty),
      Layer.provide(Ripgrep.defaultLayer),
    ),
)

function isZodType(value: unknown): value is z.ZodType {
  return typeof value === "object" && value !== null && "_zod" in value
}

function isPluginTool(value: unknown): value is ToolDefinition {
  return typeof value === "object" && value !== null && "args" in value && "description" in value && "execute" in value
}

function isJsonSchemaDefinition(value: unknown): value is JSONSchema7Definition {
  return typeof value === "boolean" || (typeof value === "object" && value !== null && !Array.isArray(value))
}

function legacyJsonSchema(entries: [string, unknown][]): JSONSchema7 {
  const properties = Object.fromEntries(
    entries.filter((entry): entry is [string, JSONSchema7Definition] => isJsonSchemaDefinition(entry[1])),
  )
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
  }
}

function zodJsonSchema(schema: z.ZodType): JSONSchema7 {
  const result = normalizeZodJsonSchema(z.toJSONSchema(schema, { io: "input", metadata: zodMetadataRegistry(schema) }))
  if (!isJsonSchemaObject(result)) throw new Error("plugin tool Zod schema produced a non-object JSON Schema")
  const { $defs, ...rest } = result
  return (
    $defs && isJsonSchemaObject($defs) ? { ...rest, definitions: $defs as JSONSchema7["definitions"] } : rest
  ) as JSONSchema7
}

function zodMetadataRegistry(schema: z.ZodType) {
  const registry = z.registry<Record<string, unknown>>()
  const seen = new WeakSet<object>()
  const collect = (value: unknown) => {
    if (typeof value !== "object" || value === null) return
    if (seen.has(value)) return
    seen.add(value)

    if (isZodType(value)) {
      const metadata = typeof value.meta === "function" ? value.meta() : undefined
      const description = typeof value.description === "string" ? value.description : undefined
      const merged = {
        ...(metadata && typeof metadata === "object" ? metadata : {}),
        ...(description ? { description } : {}),
      }
      if (Object.keys(merged).length) registry.add(value, merged)
      collect(value._zod.def)
      return
    }

    for (const item of Object.values(value)) collect(item)
  }
  collect(schema)
  return registry
}

function normalizeZodJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => normalizeZodJsonSchema(item))
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter((entry) =>
        (entry[0] === "exclusiveMaximum" || entry[0] === "exclusiveMinimum") && typeof entry[1] === "boolean"
          ? false
          : true,
      )
      .map(([key, item]) => [key, normalizeZodJsonSchema(item)]),
  )
}

function isJsonSchemaObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const adaptiveNode = LayerNode.make(AdaptiveResourceDefaultLayer, [])

export const node = LayerNode.make(layer, [
  Global.node,
  Config.node,
  // The background task tools read and write tasks.
  AgentTask.node,
  Plugin.node,
  Question.node,
  Todo.node,
  Agent.node,
  Skill.node,
  Session.node,
  BackgroundJob.node,
  Provider.node,
  LSP.node,
  Instruction.node,
  RemoteFS.node,
  RemoteSession.node,
  EventV2Bridge.node,
  httpClient,
  CrossSpawnSpawner.node,
  Format.node,
  Truncate.node,
  RuntimeFlags.node,
  adaptiveNode,
  Database.node,
  ...(Features.flags.memory ? [Memory.node, SessionMemoryIntegration.node, MemoryScheduler.node] : []),
  ...(Features.flags.anchor ? [Anchor.node] : []),
  Ripgrep.node,
])

export * as ToolRegistry from "./registry"
