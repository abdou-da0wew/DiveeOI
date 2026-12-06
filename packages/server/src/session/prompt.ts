import { LayerNode } from "@diveeoi/db/effect/layer-node"
import { PermissionV1 } from "@diveeoi/db/v1/permission"
import path from "path"
import { SessionV1 } from "@diveeoi/db/v1/session"
import os from "os"
import { SessionID, MessageID, PartID } from "./schema"
import { MessageV2 } from "./message-v2"
import { SessionRevert } from "./revert"
import { Session } from "./session"
import { estimateHistoryTokens, estimateMessageTokens } from "./estimate"
import { Agent } from "../agent/agent"
import { Provider } from "@/provider/provider"
import { Composer } from "@/provider/composer"

import { type Tool as AITool, tool, jsonSchema } from "ai"
import type { JSONSchema7 } from "@ai-sdk/provider"
import { SessionCompaction } from "./compaction"
import { SystemPrompt } from "./system"
import { Instruction } from "./instruction"
import { SessionMemoryIntegration } from "./memory"
import { Plugin } from "../plugin"
import MAX_STEPS from "../session/prompt/max-steps.txt"
import { diagnoseLoop, loopMessage, LOOP_FATAL_AFTER, type LoopDiagnosis } from "./loop-guard"
import { ProviderFreeTier } from "@/provider/free-tier"

/** How many times one run may swap a model that the free tier refused. */
const MAX_FREE_TIER_ROTATIONS = 3

const LOOP_STOP_NOTICE =
  "No further tool calls will be executed for this turn. Respond with text only: state what you were trying to do, what the repeated call returned, and what you recommend doing instead."
import { ToolRegistry } from "@/tool/registry"
import { MCP } from "../mcp"
import { LSP } from "@/lsp/lsp"
import { ulid } from "ulid"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import { CrossSpawnSpawner } from "@diveeoi/db/cross-spawn-spawner"
import * as Stream from "effect/Stream"
import { Command } from "../command"
import { pathToFileURL, fileURLToPath } from "url"
import { Config } from "@/config/config"
import { ConfigMarkdown } from "@/config/markdown"
import { SessionSummary } from "./summary"
import { NamedError } from "@diveeoi/db/util/error"
import { SessionProcessor } from "./processor"
import { Tool } from "@/tool/tool"
import { Permission } from "@/permission"
import { SessionStatus } from "./status"
import { LLM } from "./llm"
import { Shell } from "@diveeoi/db/shell"
import { ShellID } from "@/tool/shell/id"
import { FSUtil } from "@diveeoi/db/fs-util"
import { RemoteFS } from "@/ssh-client/remote-fs"
import { RemoteSession } from "@/ssh-client"
import { makeSSHSpawner } from "@/ssh-client/ssh-spawner"
import { Truncate } from "@/tool/truncate"
import { Image } from "@/image/image"
import { decodeDataUrl } from "@/util/data-url"
import { Process } from "@/util/process"
import { Cause, Effect, Exit, Fiber, Latch, Layer, Option, Scope, Context, Schema, Types } from "effect"
import { Tracer } from "@/effect/tracer"
import { InstanceRef } from "@/effect/instance-ref"
import { InstanceState } from "@/effect/instance-state"
import { TaskTool, type TaskPromptOps } from "@/tool/task"
import * as overflow from "./overflow"
import { SessionRunState } from "./run-state"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { EventV2Bridge } from "@/event-v2-bridge"
import { Database } from "@diveeoi/db/database/database"
import { SessionEvent } from "@diveeoi/db/session/event"
import { SessionMessage } from "@diveeoi/db/session/message"
import { ModelV2 } from "@diveeoi/db/model"
import { ProviderV2 } from "@diveeoi/db/provider"
import { AgentAttachment, FileAttachment, Prompt, Source } from "@diveeoi/db/session/prompt"
import * as DateTime from "effect/DateTime"
import { eq } from "drizzle-orm"
import { SessionTable } from "@diveeoi/db/session/sql"
import { SessionTools } from "./tools"
import { LLMEvent } from "@diveeoi/llm"
import { Todo as SessionTodo } from "./todo"
import { useAdaptiveTargets } from "@diveeoi/db/adaptive"
import { diagnosticsEnabled, logDiagnostic, startDiagnosticOperation } from "@diveeoi/learning/diagnostics"
import * as ModelFallback from "./model-fallback"
import { WatchdogState } from "./watchdog"
import * as Watchdog from "./watchdog"

// @ts-ignore
globalThis.AI_SDK_LOG_WARNINGS = false

const decodeMessageInfo = Schema.decodeUnknownExit(SessionV1.Info)
const decodeMessagePart = Schema.decodeUnknownExit(SessionV1.Part)

const STRUCTURED_OUTPUT_DESCRIPTION = `Use this tool to return your final response in the requested structured format.

IMPORTANT:
- You MUST call this tool exactly once at the end of your response
- The input must be valid JSON matching the required schema
- Complete all necessary research and tool calls BEFORE calling this tool
- This tool provides your final answer - no further actions are taken after calling it`

const STRUCTURED_OUTPUT_SYSTEM_PROMPT = `IMPORTANT: The user has requested structured output. You MUST use the StructuredOutput tool to provide your final response. Do NOT respond with plain text - you MUST call the StructuredOutput tool with your answer formatted according to the schema.`

function isOrphanedInterruptedTool(part: SessionV1.ToolPart) {
  // cleanup() marks abandoned tool_use blocks this way after retries/aborts.
  // They are not pending work and must not trigger an assistant-prefill request.
  return part.state.status === "error" && part.state.metadata?.interrupted === true
}

function applyTokenWindow(msgs: SessionV1.WithParts[], maxTokens: number): SessionV1.WithParts[] {
  if (maxTokens <= 0) return msgs
  let compactionSummaryIdx = -1
  for (let i = msgs.length - 1; i >= 0; i--) {
    const msg = msgs[i]
    if (msg.info.role === "assistant" && msg.info.summary && msg.parts.some((p) => p.type === "compaction")) {
      compactionSummaryIdx = i
      break
    }
  }
  let estimated = 0
  let cutIdx = 0
  for (let i = msgs.length - 1; i >= 0; i--) {
    estimated += estimateMessageTokens(msgs[i])
    if (estimated > maxTokens) {
      cutIdx = i + 1
      break
    }
  }
  if (cutIdx >= msgs.length) return msgs.length > 0 ? [msgs[msgs.length - 1]] : []
  if (compactionSummaryIdx >= 0 && compactionSummaryIdx < cutIdx) cutIdx = compactionSummaryIdx
  return cutIdx > 0 ? msgs.slice(cutIdx) : msgs
}

export function composerUnavailableMessage(detail?: string) {
  const prefix = "DiveeComposer has no eligible route"
  const message = detail?.trim()
  if (!message) return `${prefix}.`
  if (message.startsWith(`${prefix}:`)) return `${prefix}. ${message.slice(prefix.length + 1).trim()}`
  if (message.startsWith(`${prefix}.`)) return message
  return `${prefix}. ${message}`
}

export interface Interface {
  readonly cancel: (sessionID: SessionID) => Effect.Effect<void>
  readonly prompt: (input: PromptInput) => Effect.Effect<SessionV1.WithParts, Image.Error>
  readonly loop: (input: LoopInput) => Effect.Effect<SessionV1.WithParts>
  readonly shell: (input: ShellInput) => Effect.Effect<SessionV1.WithParts, Session.BusyError>
  readonly command: (input: CommandInput) => Effect.Effect<SessionV1.WithParts, Image.Error>
  readonly resolvePromptParts: (template: string) => Effect.Effect<PromptInput["parts"]>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/SessionPrompt") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const status = yield* SessionStatus.Service
    const sessions = yield* Session.Service
    const agents = yield* Agent.Service
    const provider = yield* Provider.Service
    const processor = yield* SessionProcessor.Service
    const compaction = yield* SessionCompaction.Service
    const plugin = yield* Plugin.Service
    const commands = yield* Command.Service
    const config = yield* Config.Service
    const permission = yield* Permission.Service
    const fsys = yield* FSUtil.Service
    const mcp = yield* MCP.Service
    const lsp = yield* LSP.Service
    const registry = yield* ToolRegistry.Service
    const truncate = yield* Truncate.Service
    const image = yield* Image.Service
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const remoteSession = yield* RemoteSession.Service
    const scope = yield* Scope.Scope
    const instruction = yield* Instruction.Service
    const state = yield* SessionRunState.Service
    const revert = yield* SessionRevert.Service
    const summary = yield* SessionSummary.Service
    const sys = yield* SystemPrompt.Service
    const llm = yield* LLM.Service
    const events = yield* EventV2Bridge.Service
    const flags = yield* RuntimeFlags.Service
    const database = yield* Database.Service
    const todoService = yield* SessionTodo.Service
    const { db } = database

    // P3: per-session watchdog state. The supervisor fiber lives OUTSIDE the
    // run fiber (forked into the instance-lifetime scope), which is what makes
    // the interrupt-and-restart path possible: it survives the run fiber's
    // death and can cancel + re-enter the loop from the persisted checkpoint.
    // Timers and the restart count are shared between the run loop (touches)
    // and the supervisor (checks), and persist across restarts (cap:
    // Watchdog.MAX_AUTO_RESTARTS). Maps are reaped when the supervisor exits,
    // and die with the instance scope on disposal.
    const watchdogs = new Map<SessionID, WatchdogState>()
    const watchdogSupervisors = new Map<SessionID, Fiber.Fiber<unknown, unknown>>()
    // Diagnosis queued for the restarted run's first step (injected into the
    // system prompt, then cleared).
    const watchdogDiagnosis = new Map<SessionID, string>()
    // oxlint-disable-next-line require-yield -- Effect.fn requires a generator callback here to preserve TaskPromptOps inference.
    const ops = Effect.fn("SessionPrompt.ops")(function* () {
      return {
        cancel: (sessionID: SessionID) => cancel(sessionID),
        resolvePromptParts: (template: string) => resolvePromptParts(template),
        prompt: (input: PromptInput) => prompt(input).pipe(Effect.catch(Effect.die)),
      } satisfies TaskPromptOps
    })

    const cancel = Effect.fn("SessionPrompt.cancel")(function* (sessionID: SessionID) {
      yield* Tracer.info("session.cancel", { sessionID })
      yield* state.cancel(sessionID)
    })

    const resolvePromptParts = Effect.fn("SessionPrompt.resolvePromptParts")(function* (template: string) {
      const ctx = yield* InstanceState.context
      const parts: Types.DeepMutable<PromptInput["parts"]> = [{ type: "text", text: template }]
      const files = ConfigMarkdown.files(template)
      const seen = new Set<string>()
      yield* Effect.forEach(
        files,
        Effect.fnUntraced(function* (match) {
          const name = match[1]
          if (!name) return
          if (seen.has(name)) return
          seen.add(name)

          const filepath = name.startsWith("~/")
            ? path.join(os.homedir(), name.slice(2))
            : path.resolve(ctx.worktree, name)

          const info = yield* fsys.stat(filepath).pipe(Effect.option)
          if (Option.isNone(info)) {
            const found = yield* agents.get(name)
            if (found) parts.push({ type: "agent", name: found.name })
            return
          }
          const stat = info.value
          parts.push({
            type: "file",
            url: pathToFileURL(filepath).href,
            filename: name,
            mime: stat.type === "Directory" ? "application/x-directory" : "text/plain",
          })
        }),
        { concurrency: "unbounded", discard: true },
      )
      return parts
    })

    const titleGenerated = new Set<SessionID>()

    // Simple title generation - called directly from prompt() when first user message arrives
    const generateTitle = Effect.fn("SessionPrompt.generateTitle")(function* (input: {
      sessionID: SessionID
      messageContent: string
    }) {
      const session = yield* sessions.get(input.sessionID).pipe(Effect.orDie)

      // Only generate for root sessions with default title
      if (session.parentID) return
      if (!Session.isDefaultTitle(session.title)) return
      if (titleGenerated.has(input.sessionID)) return

      const ag = yield* agents.get("title").pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (!ag) return

      // Get model - try small model first, fallback to user's model
      const mdl = yield* Effect.gen(function* () {
        const small = yield* provider
          .getSmallModel(session.model?.providerID ?? ProviderV2.ID.make("openai"))
          .pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (small) return small
        if (session.model) {
          return yield* provider
            .getModel(session.model.providerID, session.model.id)
            .pipe(Effect.catch(() => Effect.succeed(undefined)))
        }
        return undefined
      }).pipe(Effect.catch(() => Effect.succeed(undefined)))

      if (!mdl) return

      // Generate title via LLM
      const text = yield* llm
        .stream({
          agent: ag,
          user: {
            id: MessageID.ascending(),
            sessionID: input.sessionID,
            time: { created: Date.now() },
            role: "user",
            agent: ag.name,
            model: { providerID: mdl.providerID, modelID: mdl.id },
          },
          system: [],
          small: true,
          tools: {},
          model: mdl,
          sessionID: input.sessionID,
          retries: 3,
          messages: [
            {
              role: "user",
              content: `Generate a title for this conversation:\n\nUser message: ${input.messageContent}`,
            },
          ],
        })
        .pipe(
          Stream.filter(LLMEvent.is.textDelta),
          Stream.map((e) => e.text),
          Stream.mkString,
          Effect.catchCause((cause) =>
            Effect.succeed("").pipe(
              Effect.tap(() => Effect.logError("failed to generate title", { error: Cause.squash(cause) })),
            ),
          ),
        )

      const cleaned = text
        .replace(/<think>[\s\S]*?<\/think>\s*/g, "")
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line.length > 0)

      if (!cleaned) return

      const t = cleaned.length > 100 ? cleaned.substring(0, 97) + "..." : cleaned
      yield* sessions.setTitle({ sessionID: input.sessionID, title: t })
      titleGenerated.add(input.sessionID)
    })

    const handleSubtask = Effect.fn("SessionPrompt.handleSubtask")(function* (input: {
      task: SessionV1.SubtaskPart
      model: Provider.Model
      lastUser: SessionV1.User
      sessionID: SessionID
      session: Session.Info
      msgs: SessionV1.WithParts[]
    }) {
      const { task, model, lastUser, sessionID, session, msgs } = input
      const ctx = yield* InstanceState.context
      const promptOps = yield* ops()
      const { task: taskTool } = yield* registry.named()
      const taskModel = task.model ? yield* getModel(task.model.providerID, task.model.modelID, sessionID) : model
      const assistantMessage: SessionV1.Assistant = yield* sessions.updateMessage({
        id: MessageID.ascending(),
        role: "assistant",
        parentID: lastUser.id,
        sessionID,
        mode: task.agent,
        agent: task.agent,
        variant: lastUser.model.variant,
        path: { cwd: ctx.directory, root: ctx.worktree },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        modelID: taskModel.id,
        providerID: taskModel.providerID,
        time: { created: Date.now() },
      })
      let part: SessionV1.ToolPart = yield* sessions.updatePart({
        id: PartID.ascending(),
        messageID: assistantMessage.id,
        sessionID: assistantMessage.sessionID,
        type: "tool",
        callID: ulid(),
        tool: TaskTool.id,
        state: {
          status: "running",
          input: {
            prompt: task.prompt,
            description: task.description,
            subagent_type: task.agent,
            command: task.command,
          },
          time: { start: Date.now() },
        },
      })
      const taskArgs = {
        prompt: task.prompt,
        description: task.description,
        subagent_type: task.agent,
        command: task.command,
      }
      yield* plugin.trigger(
        "tool.execute.before",
        { tool: TaskTool.id, sessionID, callID: part.id },
        { args: taskArgs },
      )

      const taskAgent = yield* agents.get(task.agent)
      if (!taskAgent) {
        const available = (yield* agents.list()).filter((a) => !a.hidden).map((a) => a.name)
        const hint = available.length ? ` Available agents: ${available.join(", ")}` : ""
        const error = new NamedError.Unknown({ message: `Agent not found: "${task.agent}".${hint}` })
        yield* events.publish(Session.Event.Error, { sessionID, error: error.toObject() })
        throw error
      }

      let error: Error | undefined
      const taskAbort = new AbortController()
      const result = yield* taskTool
        .execute(taskArgs, {
          agent: task.agent,
          messageID: assistantMessage.id,
          sessionID,
          abort: taskAbort.signal,
          callID: part.callID,
          extra: { bypassAgentCheck: true, promptOps },
          messages: msgs,
          metadata: (val: { title?: string; metadata?: Record<string, any> }) =>
            Effect.gen(function* () {
              part = yield* sessions.updatePart({
                ...part,
                type: "tool",
                state: { ...part.state, ...val },
              } satisfies SessionV1.ToolPart)
            }),
          ask: (req: any) =>
            permission
              .ask({
                ...req,
                sessionID,
                ruleset: Permission.merge(taskAgent.permission, session.permission ?? []),
              })
              .pipe(Effect.orDie),
        })
        .pipe(
          Effect.catchCause((cause) => {
            const defect = Cause.squash(cause)
            error = defect instanceof Error ? defect : new Error(String(defect))
            return Effect.logError("subtask execution failed", {
              error,
              agent: task.agent,
              description: task.description,
            })
          }),
          Effect.onInterrupt(() =>
            Effect.gen(function* () {
              taskAbort.abort()
              assistantMessage.finish = "tool-calls"
              assistantMessage.time.completed = Date.now()
              yield* sessions.updateMessage(assistantMessage)
              if (part.state.status === "running") {
                yield* sessions.updatePart({
                  ...part,
                  state: {
                    status: "error",
                    error: "Cancelled",
                    time: { start: part.state.time.start, end: Date.now() },
                    metadata: part.state.metadata,
                    input: part.state.input,
                  },
                } satisfies SessionV1.ToolPart)
              }
            }),
          ),
        )

      const attachments = result?.attachments?.map((attachment) => ({
        ...attachment,
        id: PartID.ascending(),
        sessionID,
        messageID: assistantMessage.id,
      }))

      yield* plugin.trigger(
        "tool.execute.after",
        { tool: TaskTool.id, sessionID, callID: part.id, args: taskArgs },
        result,
      )

      assistantMessage.finish = "tool-calls"
      assistantMessage.time.completed = Date.now()
      yield* sessions.updateMessage(assistantMessage)

      if (result && part.state.status === "running") {
        yield* sessions.updatePart({
          ...part,
          state: {
            status: "completed",
            input: part.state.input,
            title: result.title,
            metadata: result.metadata,
            output: result.output,
            attachments,
            time: { ...part.state.time, end: Date.now() },
          },
        } satisfies SessionV1.ToolPart)
      }

      if (!result) {
        yield* sessions.updatePart({
          ...part,
          state: {
            status: "error",
            error: error ? `Tool execution failed: ${error.message}` : "Tool execution failed",
            time: {
              start: part.state.status === "running" ? part.state.time.start : Date.now(),
              end: Date.now(),
            },
            metadata: part.state.status === "pending" ? undefined : part.state.metadata,
            input: part.state.input,
          },
        } satisfies SessionV1.ToolPart)
      }

      if (!task.command) return

      const summaryUserMsg: SessionV1.User = {
        id: MessageID.ascending(),
        sessionID,
        role: "user",
        time: { created: Date.now() },
        agent: lastUser.agent,
        model: lastUser.model,
      }
      yield* sessions.updateMessage(summaryUserMsg)
      yield* sessions.updatePart({
        id: PartID.ascending(),
        messageID: summaryUserMsg.id,
        sessionID,
        type: "text",
        text: "Summarize the task tool output above and continue with your task.",
        synthetic: true,
      } satisfies SessionV1.TextPart)
    })

    const shellImpl = Effect.fn("SessionPrompt.shellImpl")(function* (input: ShellInput, ready?: Latch.Latch) {
      return yield* Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const markReady = ready ? ready.open.pipe(Effect.asVoid) : Effect.void
          const { msg, part, cwd, remote } = yield* Effect.gen(function* () {
            const ctx = yield* InstanceState.context
            const session = yield* sessions.get(input.sessionID).pipe(Effect.orDie)
            if (session.revert) {
              yield* revert.cleanup(session)
            }
            const agent = yield* agents.get(input.agent)
            if (!agent) {
              const available = (yield* agents.list()).filter((a) => !a.hidden).map((a) => a.name)
              const hint = available.length ? ` Available agents: ${available.join(", ")}` : ""
              const error = new NamedError.Unknown({ message: `Agent not found: "${input.agent}".${hint}` })
              yield* events.publish(Session.Event.Error, { sessionID: input.sessionID, error: error.toObject() })
              throw error
            }
            const model = input.model ?? agent.model ?? (yield* currentModel(input.sessionID))
            const userMsg: SessionV1.User = {
              id: input.messageID ?? MessageID.ascending(),
              sessionID: input.sessionID,
              time: { created: Date.now() },
              role: "user",
              agent: input.agent,
              model: { providerID: model.providerID, modelID: model.modelID },
            }
            yield* sessions.updateMessage(userMsg)
            const userPart: SessionV1.Part = {
              type: "text",
              id: PartID.ascending(),
              messageID: userMsg.id,
              sessionID: input.sessionID,
              text: "The following tool was executed by the user",
              synthetic: true,
            }
            yield* sessions.updatePart(userPart)

            const msg: SessionV1.Assistant = {
              id: MessageID.ascending(),
              sessionID: input.sessionID,
              parentID: userMsg.id,
              mode: input.agent,
              agent: input.agent,
              cost: 0,
              path: { cwd: ctx.directory, root: ctx.worktree },
              time: { created: Date.now() },
              role: "assistant",
              tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
              modelID: model.modelID,
              providerID: model.providerID,
            }
            yield* sessions.updateMessage(msg)
            const started = Date.now()
            const part: SessionV1.ToolPart = {
              type: "tool",
              id: PartID.ascending(),
              messageID: msg.id,
              sessionID: input.sessionID,
              tool: ShellID.ToolID,
              callID: ulid(),
              state: {
                status: "running",
                time: { start: started },
                input: { command: input.command },
              },
            }
            yield* sessions.updatePart(part)
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Shell.Started, {
                sessionID: input.sessionID,
                messageID: SessionMessage.ID.create(),
                timestamp: DateTime.makeUnsafe(started),
                callID: part.callID,
                command: input.command,
              })
            }
            return { msg, part, cwd: ctx.directory, remote: ctx.remote }
          }).pipe(Effect.ensuring(markReady))

          const cfg = yield* config.get()
          const sh = Shell.preferred(cfg.shell)
          const args = Shell.args(sh, input.command, cwd)
          let output = ""
          let aborted = false

          const finish = Effect.uninterruptible(
            Effect.gen(function* () {
              if (aborted) {
                output += "\n\n" + ["<metadata>", "User aborted the command", "</metadata>"].join("\n")
              }
              const completed = Date.now()
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Shell.Ended, {
                  sessionID: input.sessionID,
                  timestamp: DateTime.makeUnsafe(completed),
                  callID: part.callID,
                  output,
                })
              }
              if (!msg.time.completed) {
                msg.time.completed = completed
                yield* sessions.updateMessage(msg)
              }
              if (part.state.status === "running") {
                part.state = {
                  status: "completed",
                  time: { ...part.state.time, end: completed },
                  input: part.state.input,
                  title: "",
                  metadata: { output, description: "" },
                  output,
                }
                yield* sessions.updatePart(part)
              }
            }),
          )

          const exit = yield* restore(
            Effect.gen(function* () {
              const shellEnv = yield* plugin.trigger(
                "shell.env",
                { cwd, sessionID: input.sessionID, callID: part.callID },
                { env: {} },
              )
              const cmd = ChildProcess.make(sh, args, {
                cwd,
                extendEnv: true,
                env: { ...shellEnv.env, TERM: "dumb" },
                stdin: "ignore",
                forceKillAfter: "3 seconds",
              })
              const activeSpawner = remote ? makeSSHSpawner(yield* remoteSession.acquire(remote)) : spawner
              const handle = yield* activeSpawner.spawn(cmd)
              yield* Stream.runForEach(Stream.decodeText(handle.all), (chunk) =>
                Effect.gen(function* () {
                  output += chunk
                  if (part.state.status === "running") {
                    part.state.metadata = { output, description: "" }
                    yield* sessions.updatePart(part)
                  }
                }),
              )
              yield* handle.exitCode
            }).pipe(Effect.scoped, Effect.orDie),
          ).pipe(Effect.exit)

          if (Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause) && !Cause.hasDies(exit.cause)) {
            aborted = true
          }
          yield* finish

          if (Exit.isFailure(exit) && !aborted && !Cause.hasInterruptsOnly(exit.cause)) {
            return yield* Effect.failCause(exit.cause)
          }

          return { info: msg, parts: [part] }
        }),
      )
    })

    /**
     * Resolve the model for a step, rotating away from one the gateway refuses.
     *
     * A free-price model can still require a key (or be retired upstream) while it is still
     * listed in the catalog - see @/provider/free-tier. Dying there loses the whole turn, so
     * when the process has learned that a model is unusable we substitute the provider's
     * cheapest routable model for the rest of the run and say so on the event bus.
     */
    const getModel = Effect.fn("SessionPrompt.getModel")(function* (
      providerID: ProviderV2.ID,
      modelID: ModelV2.ID,
      sessionID: SessionID,
    ) {
      // DiveeComposer is a router, not a concrete model: it is never "refused by the free
      // tier" itself, and its own name must not be learned as unusable.
      if (
        !Composer.isComposer(providerID, modelID) &&
        !ProviderFreeTier.isRoutable(String(providerID), String(modelID))
      ) {
        const replacement = yield* provider.getSmallModel(providerID)
        if (replacement && replacement.id !== modelID) {
          yield* Effect.logWarning("model needs a key, rotating", {
            "session.id": sessionID,
            from: `${providerID}/${modelID}`,
            to: `${replacement.providerID}/${replacement.id}`,
          })
          yield* events.publish(Session.Event.Error, {
            sessionID,
            error: new NamedError.Unknown({
              message: `Model ${providerID}/${modelID} is unavailable without an API key. Using ${replacement.providerID}/${replacement.id} instead.`,
            }).toObject(),
          })
          return replacement
        }
      }
      const latestAssistant = yield* sessions
        .findMessage(sessionID, (message) => message.info.role === "assistant" && (message.info.tokens?.input ?? 0) > 0)
        .pipe(Effect.orDie)
      const latestAssistantInfo = Option.isSome(latestAssistant) ? latestAssistant.value.info : undefined
      // Fit against what the next provider will actually receive: the stored `input`
      // excludes cache read/write tokens, but the real prompt includes the cached
      // prefix. Fitting on the non-cached figure routed sessions to models whose
      // window could not hold the true context (guaranteed 413 + compaction churn).
      const usage = latestAssistantInfo?.role === "assistant" ? latestAssistantInfo.tokens : undefined
      const contextUsageTokens = usage ? (usage.input ?? 0) + (usage.cache?.read ?? 0) + (usage.cache?.write ?? 0) : 0
      const exit = yield* provider.getModel(providerID, modelID, contextUsageTokens).pipe(Effect.exit)
      if (Exit.isSuccess(exit)) return exit.value
      const err = Cause.squash(exit.cause)
      if (Provider.ModelNotFoundError.isInstance(err)) {
        const hint = err.suggestions?.length ? ` Did you mean: ${err.suggestions.join(", ")}?` : ""
        // Composer reports why it has no route (quota, credentials, consent); show its safe,
        // user-facing reason. Do not surface arbitrary causes from unrelated model errors.
        const isComposer = Composer.isComposer(err.providerID, err.modelID)
        const detail = isComposer && err.cause instanceof Error ? err.cause.message : undefined
        const message = isComposer
          ? composerUnavailableMessage(detail)
          : `Model not found: ${err.providerID}/${err.modelID}.${hint}`
        yield* events.publish(Session.Event.Error, {
          sessionID,
          error: new NamedError.Unknown({ message }).toObject(),
        })
      }
      return yield* Effect.die(err)
    })

    const currentModel = Effect.fnUntraced(function* (sessionID: SessionID) {
      const current = yield* db
        .select({ model: SessionTable.model })
        .from(SessionTable)
        .where(eq(SessionTable.id, sessionID))
        .get()
        .pipe(Effect.orDie)
      if (current?.model) {
        return {
          providerID: ProviderV2.ID.make(current.model.providerID),
          modelID: ModelV2.ID.make(current.model.id),
          ...(current.model.variant && current.model.variant !== "default" ? { variant: current.model.variant } : {}),
        }
      }
      const match = yield* sessions
        .findMessage(sessionID, (m) => m.info.role === "user" && !!m.info.model)
        .pipe(Effect.orDie)
      if (Option.isSome(match) && match.value.info.role === "user") return match.value.info.model
      return yield* provider.defaultModel().pipe(Effect.orDie)
    })

    const createUserMessage = Effect.fn("SessionPrompt.createUserMessage")(function* (input: PromptInput) {
      const agentName = input.agent
      const ag = agentName ? yield* agents.get(agentName) : yield* agents.defaultInfo()
      if (!ag) {
        const available = (yield* agents.list()).filter((a) => !a.hidden).map((a) => a.name)
        const hint = available.length ? ` Available agents: ${available.join(", ")}` : ""
        const error = new NamedError.Unknown({ message: `Agent not found: "${agentName}".${hint}` })
        yield* events.publish(Session.Event.Error, { sessionID: input.sessionID, error: error.toObject() })
        throw error
      }

      const current = yield* db
        .select({ agent: SessionTable.agent, model: SessionTable.model })
        .from(SessionTable)
        .where(eq(SessionTable.id, input.sessionID))
        .get()
        .pipe(Effect.orDie)
      const permissionSession = yield* sessions.get(input.sessionID).pipe(Effect.orDie)
      const readPermissionRules = Permission.merge(ag.permission, permissionSession.permission ?? [])
      const model = input.model ?? ag.model ?? (yield* currentModel(input.sessionID))
      const same = ag.model && model.providerID === ag.model.providerID && model.modelID === ag.model.modelID
      const full =
        !input.variant && ag.variant && same
          ? yield* provider
              .getModel(model.providerID, model.modelID)
              .pipe(Effect.catchIf(Provider.ModelNotFoundError.isInstance, () => Effect.succeed(undefined)))
          : undefined
      const variant = input.variant ?? (ag.variant && full?.variants?.[ag.variant] ? ag.variant : undefined)

      const info: SessionV1.User = {
        id: input.messageID ?? MessageID.ascending(),
        role: "user",
        sessionID: input.sessionID,
        time: { created: Date.now() },
        tools: input.tools,
        agent: ag.name,
        model: {
          providerID: model.providerID,
          modelID: model.modelID,
          variant,
        },
        system: input.system,
        format: input.format,
      }

      if (current?.agent !== info.agent) {
        yield* events.publish(SessionEvent.AgentSwitched, {
          sessionID: input.sessionID,
          messageID: SessionMessage.ID.create(),
          timestamp: DateTime.makeUnsafe(info.time.created),
          agent: info.agent,
        })
      }
      if (
        current?.model?.providerID !== info.model.providerID ||
        current.model.id !== info.model.modelID ||
        (current.model.variant === "default" ? undefined : current.model.variant) !== info.model.variant
      ) {
        yield* events.publish(SessionEvent.ModelSwitched, {
          sessionID: input.sessionID,
          messageID: SessionMessage.ID.create(),
          timestamp: DateTime.makeUnsafe(info.time.created),
          model: {
            id: ModelV2.ID.make(info.model.modelID),
            providerID: ProviderV2.ID.make(info.model.providerID),
            variant: ModelV2.VariantID.make(info.model.variant ?? "default"),
          },
        })
      }

      yield* Effect.addFinalizer(() => instruction.clear(info.id))

      type Draft<T> = T extends SessionV1.Part ? Omit<T, "id"> & { id?: string } : never
      const assign = (part: Draft<SessionV1.Part>): SessionV1.Part => ({
        ...part,
        id: part.id ? PartID.make(part.id) : PartID.ascending(),
      })

      const resolvePart: (part: PromptInput["parts"][number]) => Effect.Effect<Draft<SessionV1.Part>[]> = Effect.fn(
        "SessionPrompt.resolveUserPart",
      )(function* (part) {
        if (part.type === "file") {
          if (part.source?.type === "resource") {
            const { clientName, uri } = part.source
            yield* Effect.logInfo("mcp resource", { clientName, uri, mime: part.mime })
            const pieces: Draft<SessionV1.Part>[] = [
              {
                messageID: info.id,
                sessionID: input.sessionID,
                type: "text",
                synthetic: true,
                text: `Reading MCP resource: ${part.filename} (${uri})`,
              },
            ]
            const exit = yield* mcp.readResource(clientName, uri).pipe(Effect.exit)
            if (Exit.isSuccess(exit)) {
              const content = exit.value
              if (!content) throw new Error(`Resource not found: ${clientName}/${uri}`)
              const items = Array.isArray(content.contents) ? content.contents : [content.contents]
              for (const c of items) {
                if ("text" in c && c.text) {
                  pieces.push({
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: c.text,
                  })
                } else if ("blob" in c && c.blob) {
                  const mime = "mimeType" in c ? c.mimeType : part.mime
                  pieces.push({
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: `[Binary content: ${mime}]`,
                  })
                }
              }
              pieces.push({ ...part, messageID: info.id, sessionID: input.sessionID })
            } else {
              const error = Cause.squash(exit.cause)
              yield* Effect.logError("failed to read MCP resource", { error, clientName, uri })
              const message = error instanceof Error ? error.message : String(error)
              pieces.push({
                messageID: info.id,
                sessionID: input.sessionID,
                type: "text",
                synthetic: true,
                text: `Failed to read MCP resource ${part.filename}: ${message}`,
              })
            }
            return pieces
          }
          const url = new URL(part.url)
          switch (url.protocol) {
            case "data:":
              if (part.mime === "text/plain") {
                return [
                  {
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: `Called the Read tool with the following input: ${JSON.stringify({ filePath: part.filename })}`,
                  },
                  {
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: decodeDataUrl(part.url),
                  },
                  { ...part, messageID: info.id, sessionID: input.sessionID },
                ]
              }
              break
            case "file:": {
              yield* Effect.logInfo("file", { mime: part.mime })
              const filepath = fileURLToPath(part.url)
              const mime = (yield* fsys.isDir(filepath)) ? "application/x-directory" : part.mime

              const { read } = yield* registry.named()
              const execRead = (args: Parameters<typeof read.execute>[0], extra?: Tool.Context["extra"]) => {
                const controller = new AbortController()
                return read
                  .execute(args, {
                    sessionID: input.sessionID,
                    abort: controller.signal,
                    agent: ag.name,
                    messageID: info.id,
                    extra: { ...extra },
                    messages: [],
                    metadata: () => Effect.void,
                    ask: (request) =>
                      permission
                        .ask({
                          ...request,
                          sessionID: input.sessionID,
                          tool: { messageID: info.id, callID: ulid() },
                          ruleset: readPermissionRules,
                        })
                        .pipe(Effect.orDie),
                  })
                  .pipe(Effect.onInterrupt(() => Effect.sync(() => controller.abort())))
              }

              if (mime === "text/plain") {
                let offset: number | undefined
                let limit: number | undefined
                const range = { start: url.searchParams.get("start"), end: url.searchParams.get("end") }
                if (range.start != null) {
                  const filePathURI = part.url.split("?")[0]
                  let start = parseInt(range.start)
                  let end = range.end ? parseInt(range.end) : undefined
                  if (start === end) {
                    const symbols = yield* lsp.documentSymbol(filePathURI).pipe(Effect.catch(() => Effect.succeed([])))
                    for (const symbol of symbols) {
                      let r: LSP.Range | undefined
                      if ("range" in symbol) r = symbol.range
                      else if ("location" in symbol) r = symbol.location.range
                      if (r?.start?.line != null && r.start.line + 1 === start) {
                        start = r.start.line
                        end = r?.end?.line ?? start
                        break
                      }
                    }
                  }
                  offset = Math.max(start, 1)
                  if (end) limit = end - (offset - 1)
                }
                const args = { filePath: filepath, offset, limit }
                const pieces: Draft<SessionV1.Part>[] = [
                  {
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: `Called the Read tool with the following input: ${JSON.stringify(args)}`,
                  },
                ]
                const exit = yield* provider.getModel(info.model.providerID, info.model.modelID).pipe(
                  Effect.flatMap((mdl) => execRead(args, { model: mdl })),
                  Effect.exit,
                )
                if (Exit.isSuccess(exit)) {
                  const result = exit.value
                  pieces.push({
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: result.output,
                  })
                  if (result.attachments?.length) {
                    pieces.push(
                      ...result.attachments.map((a) => ({
                        ...a,
                        synthetic: true,
                        filename: a.filename ?? part.filename,
                        messageID: info.id,
                        sessionID: input.sessionID,
                      })),
                    )
                  } else {
                    pieces.push({ ...part, mime, messageID: info.id, sessionID: input.sessionID })
                  }
                } else {
                  const error = Cause.squash(exit.cause)
                  yield* Effect.logError("failed to read file", { error, filepath })
                  const message = error instanceof Error ? error.message : String(error)
                  yield* events.publish(Session.Event.Error, {
                    sessionID: input.sessionID,
                    error: new NamedError.Unknown({ message }).toObject(),
                  })
                  pieces.push({
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: `Read tool failed to read ${filepath} with the following error: ${message}`,
                  })
                }
                return pieces
              }

              if (mime === "application/x-directory") {
                const args = { filePath: filepath }
                const exit = yield* execRead(args).pipe(Effect.exit)
                if (Exit.isFailure(exit)) {
                  const error = Cause.squash(exit.cause)
                  yield* Effect.logError("failed to read directory", { error, filepath })
                  const message = error instanceof Error ? error.message : String(error)
                  yield* events.publish(Session.Event.Error, {
                    sessionID: input.sessionID,
                    error: new NamedError.Unknown({ message }).toObject(),
                  })
                  return [
                    {
                      messageID: info.id,
                      sessionID: input.sessionID,
                      type: "text",
                      synthetic: true,
                      text: `Read tool failed to read ${filepath} with the following error: ${message}`,
                    },
                  ]
                }
                return [
                  {
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: `Called the Read tool with the following input: ${JSON.stringify(args)}`,
                  },
                  {
                    messageID: info.id,
                    sessionID: input.sessionID,
                    type: "text",
                    synthetic: true,
                    text: exit.value.output,
                  },
                  { ...part, mime, messageID: info.id, sessionID: input.sessionID },
                ]
              }

              return [
                {
                  messageID: info.id,
                  sessionID: input.sessionID,
                  type: "text",
                  synthetic: true,
                  text: `Called the Read tool with the following input: {"filePath":"${filepath}"}`,
                },
                {
                  id: part.id,
                  messageID: info.id,
                  sessionID: input.sessionID,
                  type: "file",
                  url:
                    `data:${mime};base64,` +
                    Buffer.from(yield* fsys.readFile(filepath).pipe(Effect.catch(Effect.die))).toString("base64"),
                  mime,
                  filename: part.filename!,
                  source: part.source,
                },
              ]
            }
          }
        }

        if (part.type === "agent") {
          const perm = Permission.evaluate("task", part.name, ag.permission)
          const hint = perm.action === "deny" ? " . Invoked by user; guaranteed to exist." : ""
          return [
            { ...part, messageID: info.id, sessionID: input.sessionID },
            {
              messageID: info.id,
              sessionID: input.sessionID,
              type: "text",
              synthetic: true,
              text:
                " Use the above message and context to generate a prompt and call the task tool with subagent: " +
                part.name +
                hint,
            },
          ]
        }

        return [{ ...part, messageID: info.id, sessionID: input.sessionID }]
      })

      const resolvedParts = yield* Effect.forEach(input.parts, resolvePart, { concurrency: "unbounded" }).pipe(
        Effect.map((x) => x.flat().map(assign)),
      )

      yield* plugin.trigger(
        "chat.message",
        {
          sessionID: input.sessionID,
          agent: input.agent,
          model: input.model,
          messageID: input.messageID,
          variant: input.variant,
        },
        { message: info, parts: resolvedParts },
      )

      const parts = yield* Effect.forEach(resolvedParts, (part) =>
        part.type === "file" && part.mime.startsWith("image/")
          ? image.normalize(part).pipe(
              Effect.catchIf(
                (error) => error instanceof Image.ResizerUnavailableError,
                () => Effect.succeed(part),
              ),
            )
          : Effect.succeed(part),
      )

      const parsed = decodeMessageInfo(info, { errors: "all", propertyOrder: "original" })
      if (Exit.isFailure(parsed)) {
        yield* Effect.logError("invalid user message before save", {
          sessionID: input.sessionID,
          messageID: info.id,
          agent: info.agent,
          model: info.model,
          cause: Cause.pretty(parsed.cause),
        })
      }
      for (const [index, part] of parts.entries()) {
        const p = decodeMessagePart(part, { errors: "all", propertyOrder: "original" })
        if (Exit.isSuccess(p)) continue
        yield* Effect.logError("invalid user part before save", {
          sessionID: input.sessionID,
          messageID: info.id,
          partID: part.id,
          partType: part.type,
          index,
          cause: Cause.pretty(p.cause),
          part,
        })
      }

      yield* sessions.updateMessage(info)
      for (const part of parts) yield* sessions.updatePart(part)
      const nextPrompt = parts.reduce(
        (result, part) => {
          if (part.type === "text") {
            if (part.synthetic) result.synthetic.push(part.text)
            else result.text.push(part.text)
          }
          if (part.type === "file") {
            result.files.push(
              new FileAttachment({
                uri: part.url,
                mime: part.mime,
                name: part.filename,
                source: part.source
                  ? new Source({
                      start: part.source.text.start,
                      end: part.source.text.end,
                      text: part.source.text.value,
                    })
                  : undefined,
              }),
            )
          }
          if (part.type === "agent") {
            result.agents.push(
              new AgentAttachment({
                name: part.name,
                source: part.source
                  ? new Source({
                      start: part.source.start,
                      end: part.source.end,
                      text: part.source.value,
                    })
                  : undefined,
              }),
            )
          }
          return result
        },
        {
          text: [] as string[],
          files: [] as FileAttachment[],
          agents: [] as AgentAttachment[],
          synthetic: [] as string[],
        },
      )
      // Temporary dual-write while migrating session messages to v2 events (removal in v2).
      if (flags.experimentalEventSystem) {
        yield* events.publish(SessionEvent.Prompted, {
          sessionID: input.sessionID,
          messageID: SessionMessage.ID.create(),
          timestamp: DateTime.makeUnsafe(info.time.created),
          delivery: "steer",
          prompt: new Prompt({
            text: nextPrompt.text.join("\n"),
            files: nextPrompt.files,
            agents: nextPrompt.agents,
          }),
        })
      }
      for (const text of nextPrompt.synthetic) {
        // Temporary dual-write while migrating session messages to v2 events (removal in v2).
        if (flags.experimentalEventSystem) {
          yield* events.publish(SessionEvent.Synthetic, {
            sessionID: input.sessionID,
            messageID: SessionMessage.ID.create(),
            timestamp: DateTime.makeUnsafe(info.time.created),
            text,
          })
        }
      }

      return { info, parts }
    }, Effect.scoped)

    const prompt = Effect.fn("SessionPrompt.prompt")(function* (input: PromptInput) {
      const session = yield* sessions.get(input.sessionID).pipe(Effect.orDie)
      yield* revert.cleanup(session)
      const message = yield* createUserMessage(input)
      yield* sessions.touch(input.sessionID)

      // Generate title for first user message (fire and forget in background)
      const isRealUserMessage =
        message.info.role === "user" && !message.parts.every((p) => "synthetic" in p && p.synthetic)
      if (isRealUserMessage) {
        // Extract text content from message parts for title generation
        const textContent = message.parts
          .filter((p): p is SessionV1.TextPart => p.type === "text")
          .map((p) => p.text)
          .join("\n")
        if (textContent) {
          yield* generateTitle({ sessionID: input.sessionID, messageContent: textContent }).pipe(
            Effect.catch(() => Effect.void),
            Effect.forkIn(scope),
          )
        }
      }

      // Targeted Learning: an @book: mention marks the session as targeted (sticky).
      {
        const mentionText = message.parts
          .filter((p): p is SessionV1.TextPart => p.type === "text")
          .map((p) => p.text)
          .join("\n")
        if (mentionText.includes("@book:")) {
          const tlMeta = yield* Effect.promise(async () => {
            try {
              const turn = await import("@diveeoi/learning/session/turn")
              return await turn.attachBookMentions(mentionText, session.metadata?.["targetedLearning"] as never)
            } catch {
              return null
            }
          })
          if (tlMeta) {
            yield* sessions.setMetadata({
              sessionID: input.sessionID,
              metadata: { ...session.metadata, targetedLearning: tlMeta } as never,
            })
            yield* Effect.sync(() =>
              logDiagnostic(
                "session",
                "books.attached",
                {
                  sessionId: input.sessionID,
                  bookCount: tlMeta.books.length,
                  missingCount: tlMeta.missing?.length ?? 0,
                },
                tlMeta.missing?.length ? "warn" : "info",
              ),
            )
          }
        }
      }

      const permissions: PermissionV1.Rule[] = []
      for (const [t, enabled] of Object.entries(input.tools ?? {})) {
        permissions.push({ permission: t, action: enabled ? "allow" : "deny", pattern: "*" })
      }
      if (permissions.length > 0) {
        session.permission = permissions
        yield* sessions.setPermission({ sessionID: session.id, permission: permissions })
      }

      if (input.noReply === true) return message
      return yield* loop({ sessionID: input.sessionID })
    })

    const lastAssistant = Effect.fnUntraced(function* (sessionID: SessionID) {
      const match = yield* sessions.findMessage(sessionID, (m) => m.info.role !== "user").pipe(Effect.orDie)
      if (Option.isSome(match)) return match.value
      const msgs = yield* sessions.messages({ sessionID, limit: 1 }).pipe(Effect.orDie)
      if (msgs.length > 0) return msgs[0]
      // A fresh session has no messages yet; attaching a shell used to crash
      // with a raw 500 ("Impossible"). Hand back a synthetic assistant record
      // the shell attach can bind to (never persisted).
      return {
        info: {
          id: `msg_shell_${Date.now().toString(36)}`,
          sessionID,
          role: "assistant",
          agent: "build",
          providerID: "synthetic",
          modelID: "shell",
          model: { providerID: "synthetic", id: "shell" },
          time: { created: Date.now() },
        },
        parts: [],
      } as any
    })

    const runLoop = Effect.fn("SessionPrompt.run")(function* (sessionID: SessionID) {
      const ctx = yield* InstanceState.context
      let structured: unknown
      let step = 0
      let groundingRetryPrompt: string | undefined
      let groundingRetryUsed = false
      // Consecutive steps that ended in the same repetition diagnosis (draft-10 P3).
      let loopStrikes = 0
      let loopDiagnosis: LoopDiagnosis | undefined
      // P9: tracks the last injected todo-nudge signature so a pending set that
      // has not changed since the last nudge does not produce a duplicate nudge.
      let lastTodoNudgeKey: string | undefined
      // P9: completion-gate nudge counter; capped at 3 per session so an agent
      // that ignores the gate cannot loop forever.
      let todoNudgeCount: number | undefined
      // P3: per-run watchdog state. Touches on every LLM event + persisted
      // part so the supervisor can detect no-progress stalls. State is
      // per-session (not per-run) so a restarted run keeps the same timers and
      // restart count — the cap counts restarts per session, per the plan.
      let watchdog = watchdogs.get(sessionID)
      if (!watchdog) {
        watchdog = new WatchdogState()
        watchdogs.set(sessionID, watchdog)
      }
      const session = yield* sessions.get(sessionID).pipe(Effect.orDie)
      const memory = yield* SessionMemoryIntegration.Service
      const targetedMode =
        (session.metadata?.["targetedLearning"] as { mode?: string } | undefined)?.mode === "targeted"

      // P3: arm the watchdog supervisor — ONE per session, forked into the
      // instance-lifetime scope (NOT the run fiber's scope), so it survives
      // the run fiber's death and can perform the interrupt-and-restart
      // itself. It wakes on heartbeatIntervalMs (adaptive: 60s/45s/30s by
      // tier); on a stall it cancels the wedged run and re-enters the loop
      // from the persisted checkpoint with the diagnosis injected into the
      // restarted run's system prompt. After Watchdog.MAX_AUTO_RESTARTS
      // restarts without progress the session is paused with a degraded
      // error event instead.
      if (!watchdogSupervisors.has(sessionID)) {
        const supervisor = Effect.gen(function* () {
          const thresholds = yield* Watchdog.adaptiveThresholds()
          const reap = Effect.sync(() => {
            watchdogSupervisors.delete(sessionID)
            watchdogs.delete(sessionID)
            watchdogDiagnosis.delete(sessionID)
          })
          while (true) {
            yield* Effect.sleep(thresholds.heartbeatMs)
            const wd = watchdogs.get(sessionID)
            if (!wd) return // reaped (run finished or instance disposed)
            if (!wd.isStalled(thresholds.stallMs)) continue

            const runStatus = yield* status.get(sessionID).pipe(Effect.catch(() => Effect.succeed(undefined)))
            if (!runStatus || (runStatus.type !== "busy" && runStatus.type !== "retry")) {
              // the run ended without further progress; nothing to restart
              yield* reap
              return
            }

            const stalledMs = wd.stalledFor()
            const restartCount = wd.bumpRestartCount()
            yield* Effect.logWarning("watchdog.stall.detected", {
              sessionID,
              stalledMs,
              stallThreshold: thresholds.stallMs,
              restartCount,
            })
            if (targetedMode) {
              yield* Effect.sync(() =>
                logDiagnostic(
                  "session",
                  "watchdog.stall.detected",
                  {
                    sessionId: sessionID,
                    stalledMs,
                    stallThresholdMs: thresholds.stallMs,
                    restartCount,
                  },
                  "warn",
                ),
              )
            }

            // Mark interrupted so late touches from the dying fiber cannot
            // reset the timers mid-cancel.
            wd.markInterrupted()

            if (restartCount > Watchdog.MAX_AUTO_RESTARTS) {
              // Cap reached: pause the session as degraded — full cancel
              // (including background jobs) and a user-visible error event.
              yield* state.cancel(sessionID).pipe(Effect.catch(() => Effect.void))
              const error = new NamedError.Unknown({
                message: `Watchdog paused this session: no progress for ${Math.round(stalledMs / 1000)}s after ${Watchdog.MAX_AUTO_RESTARTS} auto-restarts.`,
              })
              yield* events
                .publish(Session.Event.Error, { sessionID, error: error.toObject() })
                .pipe(Effect.catch(() => Effect.void))
              yield* reap
              return
            }

            // Interrupt-and-restart: cancel the wedged run fiber (its prompt
            // caller unwinds through the standard interrupted-assistant path),
            // queue the diagnosis for the restarted run's first step, reset
            // the timers, and re-enter the loop. The restart is forked so the
            // supervisor keeps monitoring the new run (another stall counts
            // toward the same restart cap).
            watchdogDiagnosis.set(
              sessionID,
              Watchdog.diagnosisMessage({
                sessionID,
                kind: "no-progress",
                stalledMs,
                restartCount,
              }),
            )
            wd.reset()
            yield* state.cancel(sessionID).pipe(Effect.catch(() => Effect.void))
            yield* loop({ sessionID }).pipe(
              Effect.catch((error) => Effect.logError("watchdog restart failed", { sessionID, error })),
              Effect.forkIn(scope),
            )
          }
        }).pipe(
          // Supervisor failures must never take the instance down.
          Effect.catchCause((cause) =>
            Effect.logError("watchdog supervisor failed", { sessionID, cause: Cause.pretty(cause) }),
          ),
        )
        const fiber = yield* supervisor.pipe(Effect.forkIn(scope))
        watchdogSupervisors.set(sessionID, fiber)
      }
      // Bounded so a provider that refuses every candidate still terminates the run.
      let rotations = 0

      while (true) {
        yield* status.set(sessionID, { type: "busy" })
        yield* Tracer.info("session.loop.step", { sessionID, step })

        let msgs = yield* MessageV2.filterCompactedEffect(sessionID).pipe(
          Effect.provideService(Database.Service, database),
        )

        const { user: lastUser, assistant: lastAssistant, finished: lastFinished, tasks } = MessageV2.latest(msgs)

        if (!lastUser) throw new Error("No user message found in stream. This should never happen.")

        const lastAssistantMsg = msgs.findLast(
          (msg) => msg.info.role === "assistant" && msg.info.id === lastAssistant?.id,
        )
        // Some providers return "stop" even when the assistant message contains
        // tool calls. Keep the loop running so tool results can be sent back to
        // the model, but ignore cleanup-marked interrupted orphans.
        const hasToolCalls =
          lastAssistantMsg?.parts.some(
            (part) => part.type === "tool" && !part.metadata?.providerExecuted && !isOrphanedInterruptedTool(part),
          ) ?? false

        if (
          lastAssistant?.finish &&
          !["tool-calls"].includes(lastAssistant.finish) &&
          !hasToolCalls &&
          lastUser.id < lastAssistant.id
        ) {
          const orphan = lastAssistantMsg?.parts.find(
            (part): part is SessionV1.ToolPart => part.type === "tool" && isOrphanedInterruptedTool(part),
          )
          if (orphan) {
            yield* Effect.logWarning("loop exit with orphaned interrupted tool", {
              "session.id": sessionID,
              messageID: lastAssistant.id,
              tool: orphan.tool,
              callID: orphan.callID,
            })
          }
          yield* Tracer.info("session.loop.exit", { sessionID })
          // P9 completion gate: if the agent is finishing with pending todos,
          // honor `todo.completion_gate` (default nudge). `nudge` continues the
          // loop — the next iteration's system block already includes the static
          // open_todos block plus the dynamic nudge that fires every N tool
          // calls, so the model is forced to see them again before finishing.
          // `off` does nothing; `block` is reserved for auto-run tasks (P4) and
          // behaves like nudge in interactive sessions. Cap at 3 nudges per
          // session so an agent that ignores the gate cannot loop forever —
          // the 4th attempt surfaces a session.error and breaks.
          const todosAtExit = yield* todoService.get(sessionID).pipe(Effect.catch(() => Effect.succeed([])))
          const pendingAtExit = todosAtExit.filter((t) => t.status === "pending" || t.status === "in_progress")
          if (pendingAtExit.length > 0) {
            const cfg = yield* config.get().pipe(Effect.catch(() => Effect.succeed(undefined)))
            const gate = (cfg as any)?.todo?.completion_gate ?? "nudge"
            if (gate !== "off") {
              todoNudgeCount = (todoNudgeCount ?? 0) + 1
              if (todoNudgeCount > 3) {
                yield* events.publish(Session.Event.Error, {
                  sessionID,
                  error: new NamedError.Unknown({
                    message: `Task paused: ${pendingAtExit.length} todos remain unresolved after 3 nudges. Complete, cancel with reason, or defer explicitly.`,
                  }).toObject(),
                })
              } else {
                // Re-enter the loop instead of breaking — the next iteration's
                // system block re-renders the open_todos static block plus the
                // dynamic nudge (every N tool calls), forcing the agent to see
                // them again before any future finish attempt.
                step++
                continue
              }
            }
          }
          // Extract session memory on exit (fire and forget)
          yield* Effect.forkDetach(
            memory
              .extractSessionMemory(sessionID, msgs as any)
              .pipe(
                Effect.catch((err) => Effect.logError("Session memory extraction failed", { sessionID, error: err })),
              ),
          )
          break
        }

        step++

        // P3: touch the watchdog at the start of each step — a new loop
        // iteration is itself a progress signal.
        watchdog.touchEvent()

        const model = yield* getModel(lastUser.model.providerID, lastUser.model.modelID, sessionID)
        const cfg = yield* config.get()
        const usableTokens = overflow.usable({ cfg, model })
        // Prefer lossless compaction over the silent oldest-turn slice in
        // applyTokenWindow: when the history estimate exceeds the usable window
        // and the last finished step is not already a compaction summary, create
        // a compaction (summary + Anchor index preserved) instead of dropping
        // turns. applyTokenWindow below stays as the hard safety net for the
        // case where compaction is disabled, fails, or just ran and the tail is
        // still too large.
        if (estimateHistoryTokens(msgs) > usableTokens && lastFinished && lastFinished.summary !== true) {
          yield* compaction.create({ sessionID, agent: lastUser.agent, model: lastUser.model, auto: true })
          continue
        }
        msgs = applyTokenWindow(msgs, usableTokens)
        const task = tasks.pop()

        if (task?.type === "subtask") {
          yield* handleSubtask({ task, model, lastUser, sessionID, session, msgs })
          continue
        }

        if (task?.type === "compaction") {
          const result = yield* compaction.process({
            messages: msgs,
            parentID: lastUser.id,
            sessionID,
            auto: task.auto,
            overflow: task.overflow,
          })
          if (result === "stop") {
            // Extract session memory on compaction stop (fire and forget)
            yield* Effect.forkDetach(
              memory
                .extractSessionMemory(sessionID, msgs as any)
                .pipe(
                  Effect.catch((err) => Effect.logError("Session memory extraction failed", { sessionID, error: err })),
                ),
            )
            break
          }
          continue
        }

        if (
          lastFinished &&
          lastFinished.summary !== true &&
          (yield* compaction.isOverflow({ tokens: lastFinished.tokens, model }))
        ) {
          yield* compaction.create({ sessionID, agent: lastUser.agent, model: lastUser.model, auto: true })
          continue
        }

        const agent = yield* agents.get(lastUser.agent)
        if (!agent) {
          const available = (yield* agents.list()).filter((a) => !a.hidden).map((a) => a.name)
          const hint = available.length ? ` Available agents: ${available.join(", ")}` : ""
          const error = new NamedError.Unknown({ message: `Agent not found: "${lastUser.agent}".${hint}` })
          yield* events.publish(Session.Event.Error, { sessionID, error: error.toObject() })
          throw error
        }
        const maxSteps = agent.steps ?? Infinity
        const isLastStep = step >= maxSteps
        const msg: SessionV1.Assistant = {
          id: MessageID.ascending(),
          parentID: lastUser.id,
          role: "assistant",
          mode: agent.name,
          agent: agent.name,
          variant: lastUser.model.variant,
          path: { cwd: ctx.directory, root: ctx.worktree },
          cost: 0,
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
          modelID: model.id,
          providerID: model.providerID,
          time: { created: Date.now() },
          sessionID,
        }
        yield* sessions.updateMessage(msg)

        const finalizeInterruptedAssistant = Effect.gen(function* () {
          if (msg.time.completed) return
          msg.error ??= MessageV2.fromError(new DOMException("Aborted", "AbortError"), {
            providerID: msg.providerID,
            aborted: true,
          })
          msg.time.completed = Date.now()
          yield* sessions.updateMessage(msg)
        })

        const handle = yield* processor
          .create({
            assistantMessage: msg,
            sessionID,
            model,
          })
          .pipe(Effect.onInterrupt(() => finalizeInterruptedAssistant))

        const outcome: "break" | "continue" = yield* Effect.gen(function* () {
          const lastUserMsg = msgs.findLast((m) => m.info.role === "user")
          const bypassAgentCheck = lastUserMsg?.parts.some((p) => p.type === "agent") ?? false
          const promptOps = yield* ops()

          const tools = yield* SessionTools.resolve({
            agent,
            session,
            model,
            processor: handle,
            bypassAgentCheck,
            messages: msgs,
            promptOps,
          }).pipe(
            Effect.provideService(Plugin.Service, plugin),
            Effect.provideService(Permission.Service, permission),
            Effect.provideService(ToolRegistry.Service, registry),
            Effect.provideService(MCP.Service, mcp),
            Effect.provideService(Truncate.Service, truncate),
          )

          if (lastUser.format?.type === "json_schema") {
            tools["StructuredOutput"] = createStructuredOutputTool({
              schema: lastUser.format.schema,
              onSuccess(output) {
                structured = output
              },
            })
          }

          if (step === 1)
            yield* summary.summarize({ sessionID, messageID: lastUser.id }).pipe(Effect.ignore, Effect.forkIn(scope))

          yield* plugin.trigger("experimental.chat.messages.transform", {}, { messages: msgs })

          const legacyMsgs = msgs.map((m) => ({
            info: { role: String(m.info.role) },
            parts: m.parts.map((p) => ({ text: "text" in p ? p.text : undefined })),
          }))

          // Real, inclusive context estimate for the budget tier gates: prefer the
          // last finished step's reported usage (input + cache read/write — the
          // full prompt the provider actually saw), fall back to the parts-based
          // history estimate when no step has finished yet.
          const lastUsage = lastFinished?.tokens
          const currentTokenEstimate = lastUsage
            ? (lastUsage.input ?? 0) + (lastUsage.cache?.read ?? 0) + (lastUsage.cache?.write ?? 0)
            : estimateHistoryTokens(msgs)

          const [assembly, instructions, modelMsgs] = yield* Effect.all([
            sys.system(model, agent, legacyMsgs, sessionID, currentTokenEstimate),
            instruction.system().pipe(Effect.orDie),
            MessageV2.toModelMessagesEffect(msgs, model),
          ])
          // P3: a queued watchdog diagnosis (set by the supervisor when it
          // interrupted + restarted a stalled run) rides in the system prompt
          // of the restarted run's first step so the model knows why it lost
          // context and can change approach.
          const watchdogReminder = watchdogDiagnosis.get(sessionID)
          if (watchdogReminder) watchdogDiagnosis.delete(sessionID)
          // Cache-stable split: the stable blocks (env, base prompt, identity, skills,
          // anchors) go into `system`; everything that can change per step (budget
          // hint, reminders, todos, memory context, TL blocks, nudges) goes into
          // `systemVolatile`, which LLMRequestPrep emits as a trailing system message
          // without a cache breakpoint. Provider prefix caches on the stable message
          // therefore survive reminder/todo/memory churn instead of being busted
          // every step.
          const system = [
            ...assembly.stableParts,
            ...instructions,
            // Harness context: a few always-true facts so the model stops
            // rediscovering basics (date, mode). Kept tiny on purpose.
            [
              "<workspace-context>",
              `Today is ${new Date().toISOString().slice(0, 10)}; treat relative dates in user questions from this anchor.`,
              (session.metadata?.["targetedLearning"] as { mode?: string } | undefined)?.mode === "targeted"
                ? "Active mode: Targeted Learning — ground every claim in the attached books and cite pages."
                : null,
              "</workspace-context>",
            ]
              .filter(Boolean)
              .join("\n"),
          ]
          const systemVolatile: string[] = [...assembly.volatileParts, ...(watchdogReminder ? [watchdogReminder] : [])]

          // Targeted Learning: retrieve from the attached books and apply the gate BEFORE the
          // model is called. A refused gate answers with the hardcoded message and no LLM call.
          const tlSession = session.metadata?.["targetedLearning"] as
            | { mode?: string; bookIds?: string[]; books?: unknown[]; missing?: string[] }
            | undefined
          if (tlSession?.mode === "targeted") {
            const userTexts = msgs
              .filter((m) => m.info.role === "user")
              .map((m) =>
                m.parts
                  .filter((p) => p.type === "text" && !(p as { synthetic?: boolean }).synthetic)
                  .map((p) => (p as { text: string }).text)
                  .join("\n")
                  .replace(/@book:(?:"[^"]+"|'[^']+'|id:[\w-]+|[\w-]+)/g, "")
                  .trim(),
              )
              .filter((t) => t.length > 0)
            const turn = yield* Effect.promise(async () => {
              try {
                const mod = await import("@diveeoi/learning/session/turn")
                const rt = await import("@diveeoi/learning/runtime")
                rt.setUserSettings((cfg as { targetedLearning?: Record<string, unknown> }).targetedLearning)
                return await mod.prepareTargetedTurn({
                  sessionId: sessionID,
                  meta: tlSession as never,
                  query: userTexts[userTexts.length - 1] ?? "",
                  recentUserTurns: userTexts.slice(-3, -1),
                  settings: (cfg as { targetedLearning?: Record<string, unknown> }).targetedLearning,
                })
              } catch (err) {
                return {
                  system: [] as string[],
                  refusal: `Targeted Learning could not prepare this answer (${String(err).slice(0, 120)}).`,
                  decision: "not-ready" as const,
                }
              }
            })
            yield* Effect.sync(() =>
              logDiagnostic(
                "session",
                "targeted-turn.decision",
                {
                  sessionId: sessionID,
                  decision: turn.decision,
                  bookCount: tlSession.bookIds?.length ?? 0,
                  systemBlockCount: turn.system.length,
                  systemChars: turn.system.reduce((total, block) => total + block.length, 0),
                  refused: Boolean(turn.refusal),
                },
                turn.refusal ? "warn" : "info",
              ),
            )
            if (turn.refusal) {
              const now = Date.now()
              yield* sessions.updatePart({
                id: PartID.ascending(),
                messageID: msg.id,
                sessionID,
                type: "text",
                text: turn.refusal,
                time: { start: now, end: now },
              } as never)
              msg.finish = "stop"
              msg.time.completed = now
              yield* sessions.updateMessage(msg)
              return "break" as const
            }
            systemVolatile.push(...turn.system)
          }
          const format = lastUser.format ?? { type: "text" as const }
          if (format.type === "json_schema") systemVolatile.push(STRUCTURED_OUTPUT_SYSTEM_PROMPT)
          const isToon = (cfg.llm?.format ?? cfg.tool?.format ?? "toon") !== "json"
          if (isToon) {
            systemVolatile.push(`When calling tools, format tool call arguments in TOON format:
Tool: {name}
  Args:
    | {key}: {value}`)
          }
          // Repetition guard: a stuck model re-issues the same call forever, which burns
          // free-tier quota until the provider rate-limits. Diagnose from the persisted tool
          // history, tell the model once, and stop the run if it ignores that.
          const diagnosis = diagnoseLoop(msgs)
          loopStrikes = diagnosis && loopDiagnosis?.hash === diagnosis.hash ? loopStrikes + 1 : diagnosis ? 1 : 0
          loopDiagnosis = diagnosis
          if (diagnosis) {
            yield* Effect.logWarning("session.loop.repetition", {
              "session.id": sessionID,
              tool: diagnosis.tool,
              consecutive: diagnosis.consecutive,
              window: diagnosis.window,
              strikes: loopStrikes,
            })
            if (loopStrikes >= LOOP_FATAL_AFTER) {
              systemVolatile.push(loopMessage(diagnosis), LOOP_STOP_NOTICE)
              yield* events.publish(Session.Event.Error, {
                sessionID,
                error: new NamedError.Unknown({
                  message: `Stopped: \`${diagnosis.tool}\` repeated ${diagnosis.consecutive} times with identical arguments and did not change approach.`,
                }).toObject(),
              })
              return "break" as const
            }
            systemVolatile.push(loopMessage(diagnosis))
          }

          // P9 in-turn todo nudge: every `todoReminderEveryToolCalls` (tier-scaled
          // 10/8/6) tool calls, re-inject a one-line reminder of pending todos. The
          // static block in the system prompt is the durable version; this dynamic
          // nudge is what keeps the agent honest mid-turn — todos get forgotten
          // between tool results otherwise. Skipped when no pending todos exist or
          // when the pending set has not changed since the last nudge (no spam).
          const nudgeEvery = yield* useAdaptiveTargets((t) => Effect.succeed(t.todoReminderEveryToolCalls))
          const completedToolCalls = msgs.reduce(
            (acc, m) =>
              acc +
              m.parts.filter(
                (p) =>
                  p.type === "tool" &&
                  typeof p.state === "object" &&
                  p.state !== null &&
                  (p.state.status === "completed" || p.state.status === "error"),
              ).length,
            0,
          )
          if (nudgeEvery > 0 && completedToolCalls > 0 && completedToolCalls % nudgeEvery === 0) {
            const todos = yield* todoService.get(sessionID).pipe(Effect.catch(() => Effect.succeed([])))
            const pending = todos.filter((t) => t.status === "pending" || t.status === "in_progress")
            if (pending.length > 0) {
              const lastNudgeKey = `__todoNudge_${pending.length}_${pending.map((t) => t.content).join("|")}__`
              if (lastTodoNudgeKey !== lastNudgeKey) {
                lastTodoNudgeKey = lastNudgeKey
                const lines = pending.map((t) => `  ${t.status === "in_progress" ? "[~]" : "[ ]"} ${t.content}`)
                systemVolatile.push(
                  `<system-reminder>Reminder: ${pending.length} todo${pending.length === 1 ? "" : "s"} still pending:\n${lines.join("\n")}\nComplete, cancel with a stated reason, or explicitly defer before finishing.</system-reminder>`,
                )
              }
            }
          }

          if (groundingRetryPrompt) {
            systemVolatile.push(`<grounding-retry>\n${groundingRetryPrompt}\n</grounding-retry>`)
            groundingRetryPrompt = undefined
          }

          const modelInput: LLM.StreamInput = {
            user: lastUser,
            agent,
            permission: session.permission,
            sessionID,
            parentSessionID: session.parentID,
            system,
            systemVolatile,
            messages: [...modelMsgs, ...(isLastStep ? [{ role: "assistant" as const, content: MAX_STEPS }] : [])],
            tools,
            model,
            toolChoice: format.type === "json_schema" ? "required" : undefined,
          }
          const modelOperation =
            tlSession?.mode === "targeted" && diagnosticsEnabled("session")
              ? startDiagnosticOperation("session", "model-response", {
                  sessionId: sessionID,
                  messageId: msg.id,
                  providerId: model.providerID,
                  modelId: model.id,
                  step,
                  bookCount: tlSession.bookIds?.length ?? 0,
                })
              : undefined
          let streamEventsSinceLog = 0
          let lastStreamProgressAt = Date.now()
          const onStreamProgress = modelOperation
            ? (eventType: string, fields: Record<string, unknown> = {}) => {
                streamEventsSinceLog += 1
                const now = Date.now()
                const terminal = /(?:end|finish|error|tool-call|tool-result)$/.test(eventType)
                if (terminal || now - lastStreamProgressAt >= 1_000) {
                  modelOperation.progress(`stream.${eventType}`, {
                    streamEventCount: streamEventsSinceLog,
                    ...fields,
                  })
                  streamEventsSinceLog = 0
                  lastStreamProgressAt = now
                }
              }
            : undefined
          const modelEffect = handle.process(modelInput, onStreamProgress)
          const result = yield* modelOperation
            ? modelEffect.pipe(
                Effect.onExit((exit) =>
                  Effect.sync(() => {
                    if (Exit.isSuccess(exit)) {
                      modelOperation.complete({
                        result: exit.value,
                        finish: handle.message.finish ?? "unknown",
                        hasError: handle.message.error !== undefined,
                      })
                    } else if (Cause.hasInterruptsOnly(exit.cause)) {
                      modelOperation.cancel("interrupted")
                    } else {
                      modelOperation.fail(Cause.pretty(exit.cause), {
                        providerId: model.providerID,
                        modelId: model.id,
                      })
                    }
                  }),
                ),
              )
            : modelEffect

          // P3: the LLM stream returned — that's a progress signal. touchEvent
          // resets the no-progress stall timer so the watchdog doesn't trip
          // on a long-but-productive step.
          watchdog.touchEvent()
          watchdog.touchPart()

          if (structured !== undefined) {
            handle.message.structured = structured
            handle.message.finish = handle.message.finish ?? "stop"
            yield* sessions.updateMessage(handle.message)
            return "break" as const
          }

          // A free-price model can still be refused by the gateway (needs a key, or retired
          // upstream) while it remains listed in the catalog. Dying there loses the whole turn,
          // so record the refusal and retry this step on a model that answers. Bounded, so a
          // provider that refuses every candidate still terminates. See @/provider/free-tier.
          if (
            rotations < MAX_FREE_TIER_ROTATIONS &&
            handle.message.error !== undefined &&
            !Composer.isComposer(handle.message.providerID as any, handle.message.modelID as any) &&
            ProviderFreeTier.classify(handle.message.error) !== undefined &&
            handle.message.providerID &&
            handle.message.modelID
          ) {
            const failed = { providerID: handle.message.providerID, modelID: handle.message.modelID }
            ProviderFreeTier.markKeyRequired(failed.providerID, failed.modelID)
            const replacement = yield* provider
              .getSmallModel(failed.providerID as never)
              .pipe(Effect.catch(() => Effect.succeed(undefined)))
            if (replacement && replacement.id !== failed.modelID) {
              rotations++
              yield* Effect.logWarning("free tier refused the model, rotating", {
                "session.id": sessionID,
                from: `${failed.providerID}/${failed.modelID}`,
                to: `${replacement.providerID}/${replacement.id}`,
                attempt: rotations,
              })
              yield* events.publish(Session.Event.Error, {
                sessionID,
                error: new NamedError.Unknown({
                  message: `${failed.providerID}/${failed.modelID} is not available on the free tier. Continuing with ${replacement.providerID}/${replacement.id}.`,
                }).toObject(),
              })
              return "continue" as const
            }
          }

          // P2: model fallback chain + circuit breaker. On a classified
          // stream failure (rate_limit / server / network / timeout), the
          // breaker records the failure; if it's now open OR we've exhausted
          // the within-model retries, rotate to the next non-open model.
          // The breaker lives on the LLM service (per-process). When the
          // chain is fully exhausted, fall through to the normal error path
          // — the run will surface the failure as a session error.
          if (handle.message.error !== undefined && handle.message.providerID && handle.message.modelID) {
            const category = ModelFallback.classify(handle.message.error)
            if (
              category === "rate_limit" ||
              category === "server" ||
              category === "network" ||
              category === "timeout"
            ) {
              const breaker = llm.breaker
              if (breaker) {
                breaker.recordFailure(handle.message.providerID, handle.message.modelID)
                const primary = { providerID: handle.message.providerID, modelID: handle.message.modelID }
                const next = ModelFallback.pickNext({
                  primary,
                  breaker,
                  deriveFromCatalog: () => [], // no live catalog rotation yet — single-model fallback
                })
                if (next && (next.providerID !== primary.providerID || next.modelID !== primary.modelID)) {
                  rotations++
                  yield* Effect.logWarning("model_fallback rotating", {
                    "session.id": sessionID,
                    from: `${primary.providerID}/${primary.modelID}`,
                    to: `${next.providerID}/${next.modelID}`,
                    reason: category,
                  })
                  yield* events.publish(Session.Event.Error, {
                    sessionID,
                    error: new NamedError.Unknown({
                      message: `Model ${primary.providerID}/${primary.modelID} failed (${category}). The circuit breaker will skip it for 5 minutes; continuing with ${next.providerID}/${next.modelID}.`,
                    }).toObject(),
                  })
                  // The breaker's open state prevents re-selection of the
                  // failed model on subsequent calls — pickNext already
                  // skips it. The model swap takes effect on the next
                  // loop iteration when getModel resolves the model
                  // from the user's configured provider/model. If the
                  // failed model is the user's configured default, the
                  // breaker ensures the fallback is chosen instead
                  // until the cooldown elapses (5 min) and the model
                  // is re-tried (half-open state).
                }
              }
            }
          }

          // Targeted Learning: verify citations before accepting the final answer. Retry mode
          // removes the unverified draft and asks the model once more with the failed citations.
          if (
            tlSession?.mode === "targeted" &&
            handle.message.finish &&
            !["tool-calls", "unknown"].includes(handle.message.finish) &&
            !handle.message.error
          ) {
            const answerParts = yield* MessageV2.parts(handle.message.id).pipe(
              Effect.catch(() => Effect.succeed([] as any[])),
            )
            const answer = (answerParts as { type: string; text?: string; synthetic?: boolean }[])
              .filter((p) => p.type === "text" && !p.synthetic)
              .map((p) => p.text ?? "")
              .join("\n")
            const verification = yield* Effect.promise(async () => {
              try {
                const post = await import("@diveeoi/learning/grounding/post")
                return await post.verifyAnswer({
                  sessionId: sessionID,
                  answer,
                  settings: (cfg as { targetedLearning?: Record<string, unknown> }).targetedLearning,
                  allowRetry: !groundingRetryUsed,
                })
              } catch {
                return { verified: true as const, note: undefined, retryPrompt: undefined }
              }
            })
            if (verification.retryPrompt && !groundingRetryUsed) {
              groundingRetryUsed = true
              groundingRetryPrompt = verification.retryPrompt
              yield* Effect.logWarning("targeted-learning grounding retry", { sessionID, messageID: handle.message.id })
              yield* sessions.removeMessage({ sessionID, messageID: handle.message.id })
              return "continue" as const
            }
            if (verification.note) {
              const now = Date.now()
              yield* sessions.updatePart({
                id: PartID.ascending(),
                messageID: handle.message.id,
                sessionID,
                type: "text",
                text: `\n\n${verification.note}`,
                time: { start: now, end: now },
              } as never)
            }
          }

          const finished = handle.message.finish && !["tool-calls", "unknown"].includes(handle.message.finish)
          if (finished && !handle.message.error) {
            // Surface any content-filter finish (e.g. Anthropic stop_reason:
            // refusal) as an error. These turns may have produced no visible
            // output at all — previously the session went idle silently — or
            // partial text that was cut off by the provider's filter.
            if (handle.message.finish === "content-filter") {
              handle.message.error = new SessionV1.ContentFilterError({
                message: "The response was blocked by the provider's content filter",
              }).toObject()
              yield* sessions.updateMessage(handle.message)
              yield* events.publish(Session.Event.Error, { sessionID, error: handle.message.error })
              return "break" as const
            }
            if (format.type === "json_schema") {
              handle.message.error = new SessionV1.StructuredOutputError({
                message: "Model did not produce structured output",
                retries: 0,
              }).toObject()
              yield* sessions.updateMessage(handle.message)
              return "break" as const
            }
          }

          if (result === "stop") return "break" as const
          if (result === "compact") {
            yield* compaction.create({
              sessionID,
              agent: lastUser.agent,
              model: lastUser.model,
              auto: true,
              overflow: !handle.message.finish,
            })
          }
          return "continue" as const
        }).pipe(
          Effect.ensuring(instruction.clear(handle.message.id)),
          Effect.onInterrupt(() => finalizeInterruptedAssistant),
        )
        if (outcome === "break") break

        continue
      }

      yield* compaction.prune({ sessionID }).pipe(Effect.ignore, Effect.forkIn(scope))
      return yield* lastAssistant(sessionID)
    })

    const ensureInstanceRef = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
      InstanceRef.pipe(
        Effect.flatMap((ref) =>
          ref
            ? effect
            : InstanceState.context.pipe(Effect.flatMap((ctx) => effect.pipe(Effect.provideService(InstanceRef, ctx)))),
        ),
      )

    const loop: (input: LoopInput) => Effect.Effect<SessionV1.WithParts> = Effect.fn("SessionPrompt.loop")(function* (
      input: LoopInput,
    ) {
      return yield* state.ensureRunning(
        input.sessionID,
        lastAssistant(input.sessionID),
        ensureInstanceRef(runLoop(input.sessionID)) as Effect.Effect<SessionV1.WithParts>,
      )
    })

    const shell: (input: ShellInput) => Effect.Effect<SessionV1.WithParts, Session.BusyError> = Effect.fn(
      "SessionPrompt.shell",
    )(function* (input: ShellInput) {
      const ready = yield* Latch.make()
      return yield* state.startShell(input.sessionID, lastAssistant(input.sessionID), shellImpl(input, ready), ready)
    })

    const command = Effect.fn("SessionPrompt.command")(function* (input: CommandInput) {
      yield* Tracer.info("session.command", {
        sessionID: input.sessionID,
        command: input.command,
        agent: input.agent,
      })
      const cmd = yield* commands.get(input.command)
      if (!cmd) {
        const available = (yield* commands.list()).map((c) => c.name)
        const hint = available.length ? ` Available commands: ${available.join(", ")}` : ""
        const error = new NamedError.Unknown({ message: `Command not found: "${input.command}".${hint}` })
        yield* events.publish(Session.Event.Error, { sessionID: input.sessionID, error: error.toObject() })
        throw error
      }
      const agentName = cmd.agent ?? input.agent

      const raw = input.arguments.match(argsRegex) ?? []
      const args = raw.map((arg) => arg.replace(quoteTrimRegex, ""))
      const templateCommand = yield* Effect.promise(async () => cmd.template)

      const placeholders = templateCommand.match(placeholderRegex) ?? []
      let last = 0
      for (const item of placeholders) {
        const value = Number(item.slice(1))
        if (value > last) last = value
      }

      const withArgs = templateCommand.replaceAll(placeholderRegex, (_, index) => {
        const position = Number(index)
        const argIndex = position - 1
        if (argIndex >= args.length) return ""
        if (position === last) return args.slice(argIndex).join(" ")
        return args[argIndex]
      })
      const usesArgumentsPlaceholder = templateCommand.includes("$ARGUMENTS")
      let template = withArgs.replaceAll("$ARGUMENTS", input.arguments)

      if (placeholders.length === 0 && !usesArgumentsPlaceholder && input.arguments.trim()) {
        template = template + "\n\n" + input.arguments
      }

      const shellMatches = ConfigMarkdown.shell(template)
      if (shellMatches.length > 0) {
        const cfg = yield* config.get()
        const sh = Shell.preferred(cfg.shell)
        const results = yield* Effect.promise(() =>
          Promise.all(
            shellMatches.map(async ([, cmd]) => (await Process.text([cmd], { shell: sh, nothrow: true })).text),
          ),
        )
        let index = 0
        template = template.replace(bashRegex, () => results[index++])
      }
      template = template.trim()

      const taskModel = yield* Effect.gen(function* () {
        if (cmd.model) return Provider.parseModel(cmd.model)
        if (cmd.agent) {
          const cmdAgent = yield* agents.get(cmd.agent)
          if (cmdAgent?.model) return cmdAgent.model
        }
        if (input.model) return Provider.parseModel(input.model)
        return yield* currentModel(input.sessionID)
      })

      yield* getModel(taskModel.providerID, taskModel.modelID, input.sessionID)

      const agent = agentName ? yield* agents.get(agentName) : yield* agents.defaultInfo()
      if (!agent) {
        const available = (yield* agents.list()).filter((a) => !a.hidden).map((a) => a.name)
        const hint = available.length ? ` Available agents: ${available.join(", ")}` : ""
        const error = new NamedError.Unknown({ message: `Agent not found: "${agentName}".${hint}` })
        yield* events.publish(Session.Event.Error, { sessionID: input.sessionID, error: error.toObject() })
        throw error
      }

      const templateParts = yield* resolvePromptParts(template)
      const inputFiles = new Set(
        input.parts?.filter((part) => new URL(part.url).protocol === "file:").map((part) => fileURLToPath(part.url)),
      )
      const uniqueTemplateParts = templateParts.filter(
        (part) => part.type !== "file" || !inputFiles.has(fileURLToPath(part.url)),
      )
      const isSubtask = (agent.mode === "subagent" && cmd.subtask !== false) || cmd.subtask === true
      const parts = isSubtask
        ? [
            {
              type: "subtask" as const,
              agent: agent.name,
              description: cmd.description ?? "",
              command: input.command,
              model: { providerID: taskModel.providerID, modelID: taskModel.modelID },
              prompt: templateParts.find((y) => y.type === "text")?.text ?? "",
            },
          ]
        : [...uniqueTemplateParts, ...(input.parts ?? [])]

      const userAgent = isSubtask ? (input.agent ?? (yield* agents.defaultInfo()).name) : agent.name
      const userModel = isSubtask
        ? input.model
          ? Provider.parseModel(input.model)
          : yield* currentModel(input.sessionID)
        : taskModel

      yield* plugin.trigger(
        "command.execute.before",
        { command: input.command, sessionID: input.sessionID, arguments: input.arguments },
        { parts },
      )

      const result = yield* prompt({
        sessionID: input.sessionID,
        messageID: input.messageID,
        model: userModel,
        agent: userAgent,
        parts,
        variant: input.variant,
      })
      yield* events.publish(Command.Event.Executed, {
        name: input.command,
        sessionID: input.sessionID,
        arguments: input.arguments,
        messageID: result.info.id,
      })
      return result
    })

    return Service.of({
      cancel,
      prompt,
      loop,
      shell,
      command,
      resolvePromptParts,
    })
  }),
)

export const defaultLayer = Layer.suspend(() =>
  layer.pipe(
    Layer.provide(SessionRunState.defaultLayer),
    Layer.provide(SessionStatus.defaultLayer),
    Layer.provide(SessionCompaction.defaultLayer),
    Layer.provide(SessionProcessor.defaultLayer),
    Layer.provide(Command.defaultLayer),
    Layer.provide(Permission.defaultLayer),
    Layer.provide(MCP.defaultLayer),
    Layer.provide(LSP.defaultLayer),
    Layer.provide(ToolRegistry.defaultLayer),
    Layer.provide(Truncate.defaultLayer),
    Layer.provide(Provider.defaultLayer),
    Layer.provide(Config.defaultLayer),
    Layer.provide(Instruction.defaultLayer),
    Layer.provide(RemoteFS.defaultLayer),
    Layer.provide(Plugin.defaultLayer),
    Layer.provide(Session.defaultLayer),
    Layer.provide(SessionRevert.defaultLayer),
    Layer.provide(SessionSummary.defaultLayer),
    Layer.provide(Image.defaultLayer),
    Layer.provide(
      Layer.mergeAll(
        Agent.defaultLayer,
        Database.defaultLayer,
        SystemPrompt.defaultLayer,
        LLM.defaultLayer,
        CrossSpawnSpawner.defaultLayer,
        RuntimeFlags.defaultLayer,
        EventV2Bridge.defaultLayer,
        SessionMemoryIntegration.defaultLayer,
        // SessionTodo is used by the system prompt builder; without providing it
        // here `SessionPrompt.defaultLayer` fails to build ("Service not found:
        // @opencode/SessionTodo"), which took the whole AppLayer down with it.
        SessionTodo.defaultLayer,
      ),
    ),
  ),
)
const ModelRef = Schema.Struct({
  providerID: ProviderV2.ID,
  modelID: ModelV2.ID,
})

export const PromptInput = Schema.Struct({
  sessionID: SessionID,
  messageID: Schema.optional(MessageID),
  model: Schema.optional(ModelRef),
  agent: Schema.optional(Schema.String),
  noReply: Schema.optional(Schema.Boolean),
  tools: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)).annotate({
    description:
      "@deprecated tools and permissions have been merged, you can set permissions on the session itself now",
  }),
  format: Schema.optional(SessionV1.Format),
  system: Schema.optional(Schema.String),
  variant: Schema.optional(Schema.String),
  parts: Schema.Array(
    Schema.Union([
      SessionV1.TextPartInput,
      SessionV1.FilePartInput,
      SessionV1.AgentPartInput,
      SessionV1.SubtaskPartInput,
    ]).annotate({ discriminator: "type" }),
  ),
})
export type PromptInput = Schema.Schema.Type<typeof PromptInput>

export class LoopInput extends Schema.Class<LoopInput>("SessionPrompt.LoopInput")({
  sessionID: SessionID,
}) {}

export const ShellInput = Schema.Struct({
  sessionID: SessionID,
  messageID: Schema.optional(MessageID),
  agent: Schema.String,
  model: Schema.optional(ModelRef),
  command: Schema.String,
})
export type ShellInput = Schema.Schema.Type<typeof ShellInput>

export const CommandInput = Schema.Struct({
  messageID: Schema.optional(MessageID),
  sessionID: SessionID,
  agent: Schema.optional(Schema.String),
  model: Schema.optional(Schema.String),
  arguments: Schema.String,
  command: Schema.String,
  variant: Schema.optional(Schema.String),
  // Inlined (no identifier annotation) to keep the original SDK output — the
  // PromptInput call site below references FilePartInput by ref via the
  // Schema export in message-v2.ts.
  parts: Schema.optional(
    Schema.Array(
      Schema.Union([
        Schema.Struct({
          id: Schema.optional(PartID),
          type: Schema.Literal("file"),
          mime: Schema.String,
          filename: Schema.optional(Schema.String),
          url: Schema.String,
          source: Schema.optional(SessionV1.FilePartSource),
        }),
      ]).annotate({ discriminator: "type" }),
    ),
  ),
})
export type CommandInput = Schema.Schema.Type<typeof CommandInput>

/** @internal Exported for testing */
export function createStructuredOutputTool(input: {
  schema: Record<string, any>
  onSuccess: (output: unknown) => void
}): AITool {
  // Remove $schema property if present (not needed for tool input)
  const { $schema: _, ...toolSchema } = input.schema

  return tool({
    description: STRUCTURED_OUTPUT_DESCRIPTION,
    inputSchema: jsonSchema(toolSchema as JSONSchema7),
    async execute(args) {
      // AI SDK validates args against inputSchema before calling execute()
      input.onSuccess(args)
      return {
        output: "Structured output captured successfully.",
        title: "Structured Output",
        metadata: { valid: true },
      }
    },
    toModelOutput({ output }) {
      return {
        type: "text",
        value: output.output,
      }
    },
  })
}
const bashRegex = /!`([^`]+)`/g
// Match [Image N] as single token, quoted strings, or non-space sequences
const argsRegex = /(?:\[Image\s+\d+\]|"[^"]*"|'[^']*'|[^\s"']+)/gi
const placeholderRegex = /\$(\d+)/g
const quoteTrimRegex = /^["']|["']$/g

/**
 * The services the prompt path needs at call time.
 *
 * `SessionPrompt.node` provides these to the prompt service itself, but a caller outside
 * that layer still has to have them in context when it calls `prompt.prompt(...)` -
 * otherwise the call dies with "Service not found: @opencode/Skill" or
 * "@diveeoi/server/SessionMemoryIntegration". The tool path reads further services at call
 * time: `ToolRegistry.all` reads the skill service, the search tools read ripgrep, the patch
 * tool reads the local filesystem, and the task and question tools read the background job
 * and question services.
 *
 * `AppServices.serviceNodes` is the list every caller in the server depends on - it holds
 * this set and the rest of the application services.
 */
export const node = LayerNode.make(layer, [
  SessionMemoryIntegration.node,
  SessionStatus.node,
  Session.node,
  Agent.node,
  Provider.node,
  SessionProcessor.node,
  SessionCompaction.node,
  Plugin.node,
  Command.node,
  Config.node,
  Permission.node,
  RemoteFS.node,
  RemoteSession.node,
  MCP.node,
  LSP.node,
  ToolRegistry.node,
  Truncate.node,
  Image.node,
  CrossSpawnSpawner.node,
  Instruction.node,
  SessionRunState.node,
  SessionRevert.node,
  SessionSummary.node,
  SystemPrompt.node,
  LLM.node,
  EventV2Bridge.node,
  RuntimeFlags.node,
  Database.node,
  // P9: todoService is read in the loop for the in-turn nudge + completion gate.
  SessionTodo.node,
])

export * as SessionPrompt from "./prompt"
