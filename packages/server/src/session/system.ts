import { LayerNode } from "@diveeoi/db/effect/layer-node"
import { filesystem } from "@diveeoi/db/effect/layer-node-platform"
import { Context, Effect, Layer } from "effect"

import { InstanceState } from "@/effect/instance-state"

import PROMPT_ANCHOR from "./prompt/anchor.txt"
import PROMPT_AUTONOMY from "./prompt/autonomy.txt"
import PROMPT_DIVEEOI from "./prompt/diveeoi.txt"
import PROMPT_EXCELLENCE from "./prompt/agent-excellence.txt"
import PROMPT_CALIBRATION from "./prompt/model-calibration.txt"
import PROMPT_TASKS from "./prompt/tasks.txt"
import { Features } from "@/features"
import PROMPT_ANTHROPIC from "./prompt/anthropic.txt"
import PROMPT_DEFAULT from "./prompt/default.txt"
import PROMPT_BEAST from "./prompt/beast.txt"
import PROMPT_GEMINI from "./prompt/gemini.txt"
import PROMPT_GPT from "./prompt/gpt.txt"
import PROMPT_KIMI from "./prompt/kimi.txt"

import PROMPT_CODEX from "./prompt/codex.txt"
import PROMPT_TRINITY from "./prompt/trinity.txt"
import type { Provider } from "@/provider/provider"
import type { Agent } from "@/agent/agent"
import { Permission } from "@/permission"
import { Skill } from "@/skill"
import { AbsolutePath } from "@diveeoi/db/schema"
import { Location } from "@diveeoi/db/location"
import { LocationServiceMap } from "@diveeoi/db/location-layer"
import { PluginBoot } from "@diveeoi/db/plugin/boot"
import { Reference } from "@diveeoi/db/reference"
import { Reminders } from "./reminders"
import { Todo as SessionTodo } from "./todo"
import { SessionID } from "./schema"
import { ContextBudget } from "./context-budget"
import { coenxSandboxBootstrap } from "./sandbox-bootstrap"
import { IdentityLoader } from "./identity-loader"
import { SkillMentions } from "./skill-mentions"
import { BtwCommand } from "./btw-command"
import { SessionMemoryIntegration } from "./memory"
import { MemoryError } from "@diveeoi/memory/schema"
import { PlatformError } from "effect/PlatformError"

export function provider(model: Provider.Model) {
  if (model.api.id.includes("gpt-4") || model.api.id.includes("o1") || model.api.id.includes("o3"))
    return [PROMPT_BEAST]
  if (model.api.id.includes("gpt")) {
    if (model.api.id.includes("codex")) {
      return [PROMPT_CODEX]
    }
    return [PROMPT_GPT]
  }
  if (model.api.id.includes("gemini-")) return [PROMPT_GEMINI]
  if (model.api.id.includes("claude")) return [PROMPT_ANTHROPIC]
  if (model.api.id.toLowerCase().includes("trinity")) return [PROMPT_TRINITY]
  if (model.api.id.toLowerCase().includes("kimi")) return [PROMPT_KIMI]
  return [PROMPT_DEFAULT]
}

export interface SystemAssembly {
  /** Concatenation of stableParts + volatileParts (legacy single-array view). */
  readonly parts: string[]
  /** Blocks that change at most per session (env, base prompts, identity, skills, anchors). Cache-prefix safe. */
  readonly stableParts: string[]
  /** Blocks that can change every step (budget hint, reminders, todos, memory context). Always emitted LAST so
   *  provider prefix caches on the stable system message survive their changes. */
  readonly volatileParts: string[]
  readonly btwDetected: boolean
  readonly mentionedSkills: string[]
}

export interface Interface {
  readonly system: (
    model: Provider.Model,
    agent: Agent.Info,
    msgs: ReadonlyArray<{ info: { role: string }; parts?: ReadonlyArray<{ text?: string }> }>,
    sessionID: SessionID,
    currentTokenEstimate?: number,
  ) => Effect.Effect<SystemAssembly, MemoryError | PlatformError, any>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/SystemPrompt") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const skill = yield* Skill.Service
    const locations = yield* LocationServiceMap
    const reminderService = yield* Reminders.Service
    const todoService = yield* SessionTodo.Service
    const identityLoader = yield* IdentityLoader.Service
    const contextBudget = yield* ContextBudget.Service
    const skillMentions = yield* SkillMentions.Service
    const memory = yield* SessionMemoryIntegration.Service

    return Service.of({
      system: Effect.fn("SystemPrompt.system")(function* (
        model: Provider.Model,
        agent: Agent.Info,
        msgs: ReadonlyArray<{ info: { role: string }; parts?: ReadonlyArray<{ text?: string }> }>,
        sessionID: SessionID,
        currentTokenEstimate?: number,
      ) {
        const ctx = yield* InstanceState.context

        // Real usage (inclusive of cache read/write) makes the tier gates meaningful:
        // with a hardcoded 0 the tier was always "unlimited" and the graceful
        // degradation of identity/skills/reminders/memory never fired.
        const budgetInfo = ContextBudget.compute({ model, currentTokenEstimate: currentTokenEstimate ?? 0 })
        const tier = budgetInfo.tier

        const lastUserMsg = [...msgs].reverse().find((m) => m.info.role === "user")
        const lastUserContent = lastUserMsg?.parts?.map((p) => p.text ?? "").join(" ") ?? ""

        const mentionResult = yield* skillMentions.parse(lastUserContent)
        const btwResult = BtwCommand.parse(lastUserContent)

        const identityContent = yield* identityLoader.load()
        const identityBlock = identityLoader.format({ identity: identityContent, tier })

        const reminders = yield* reminderService.list(sessionID)
        const remindersBlock = reminderService.format(reminders, tier)

        // P9: todos were persisted and emitted `todo.updated` events but never
        // re-injected into the agent's context — the agent wrote todos and
        // promptly forgot them. The static block here is the system-prompt half
        // of the fix; in-turn nudges (dynamic) are appended in prompt.ts.
        const todos = yield* todoService.get(sessionID)
        const todosBlock = todoService.format(todos, tier)

        const references = yield* Effect.gen(function* () {
          yield* (yield* PluginBoot.Service).wait()
          return (yield* (yield* Reference.Service).list()).filter((reference) => reference.description !== undefined)
        }).pipe(Effect.provide(locations.get(Location.Ref.make({ directory: AbsolutePath.make(ctx.directory) }))))

        // Load memory context
        const projectRoot = ctx.worktree !== "/" ? ctx.worktree : ctx.directory
        const memoryContext = yield* memory.loadSessionContext(sessionID, lastUserContent, projectRoot)

        const envParts: string[] = [
          [
            `You are powered by the model named ${model.api.id}. The exact model ID is ${model.providerID}/${model.api.id}`,
            `Here is some useful information about the environment you are running in:`,
            `<env>`,
            ...(ctx.remote
              ? [
                  `  Working directory: ${ctx.directory} (remote: ${ctx.remote.user}@${ctx.remote.host})`,
                  `  Workspace root folder: ${ctx.worktree}`,
                  `  Is directory a git repo: ${"vcs" in ctx.project && ctx.project.vcs === "git" ? "yes" : "no"}`,
                  `  Platform: ${ctx.remote.platform ?? "linux"}`,
                  `  Remote host: ${ctx.remote.host}:${ctx.remote.port}`,
                  `  Today's date: ${new Date().toDateString()}`,
                  `  NOTE: You are on a REMOTE SSH session. All file/shell operations run on ${ctx.remote.host}. Use ctx_local=true on a supported tool call to run it on the LOCAL machine instead.`,
                  `  Remote transport: shell commands execute over SSH; file reads/writes/edits use the SFTP-backed filesystem. grep and glob run on the remote host with ripgrep.`,
                  `  Use the normal read, write, edit, grep, glob, and shell tools for remote work. Use ctx_local=true only when you intentionally need the local server machine.`,
                  `  SSH authentication is managed by the saved profile in Settings > Remote Sessions. Never ask the user to paste private keys or passwords into chat, and never print credentials.`,
                ]
              : [
                  `  Working directory: ${ctx.directory}`,
                  `  Workspace root folder: ${ctx.worktree}`,
                  `  Is directory a git repo: ${"vcs" in ctx.project && ctx.project.vcs === "git" ? "yes" : "no"}`,
                  `  Platform: ${process.platform}`,
                  `  Today's date: ${new Date().toDateString()}`,
                ]),
            `</env>`,
          ].join("\n"),
        ]

        if (references.length > 0) {
          envParts.push(
            [
              "Project references provide additional directories that can be accessed when relevant.",
              "<available_references>",
              ...references
                .toSorted((a, b) => a.name.localeCompare(b.name))
                .flatMap((reference) => [
                  "  <reference>",
                  `    <name>${reference.name}</name>`,
                  `    <path>${reference.path}</path>`,
                  ...(reference.description === undefined
                    ? []
                    : [`    <description>${reference.description}</description>`]),
                  "  </reference>",
                ]),
              "</available_references>",
            ].join("\n"),
          )
        }

        let skillsBlock: string | undefined
        if (!Permission.disabled(["skill"], agent.permission).has("skill")) {
          const mentionSkills =
            mentionResult.mentions.length > 0 ? skillMentions.formatMentions(mentionResult.mentions) : undefined

          if (mentionSkills && (tier === "normal" || tier === "generous" || tier === "unlimited")) {
            skillsBlock = `<skills>\n${mentionSkills}\n</skills>`
          } else {
            const list = yield* skill.available(agent)
            const defaultSkills = Skill.fmt(list, { verbose: tier === "generous" || tier === "unlimited" })
            if (defaultSkills) {
              skillsBlock = defaultSkills
            }
          }
        }

        // The anchor block explains how to recover compacted history. It is only worth its tokens
        // when the tools it names are actually reachable, so it follows the same permission gate
        // the tools themselves are subject to.
        const anchorBlock = (() => {
          if (!Features.flags.anchor) return undefined
          if (Permission.disabled(["search_memory", "recall_context"], agent.permission).size > 0) return undefined
          return PROMPT_ANCHOR
        })()

        // P8b: autonomy prompt (self-correction + model economy + checkpointing).
        // Ships alongside the anchor block — the two are co-dependent: the
        // watchdog's diagnosis injection only makes sense if the agent knows
        // how to respond (self-correction), and model economy only matters
        // once subagents can be dispatched with overrides (P5). Always
        // available when the anchor is, since both are autonomy-stack
        // concerns and disabling the anchor means the user has opted out of
        // the entire draft-10 autonomous feature set.
        const autonomyBlock = anchorBlock !== undefined ? PROMPT_AUTONOMY : undefined

        // The background-task block names the task tools, so it is only worth its tokens
        // when the agent is actually allowed to use them.
        const tasksBlock = Permission.disabled(["task"], agent.permission).size > 0 ? undefined : PROMPT_TASKS

        const budgetHint = `<budget:token_budget>${tier}:${budgetInfo.remainingTokens}</budget:token_budget>`

        const btwBlock = btwResult.found ? BtwCommand.formatForSystem(btwResult.command) : undefined
        const coenxSandboxBlock = coenxSandboxBootstrap({ platform: process.platform, remote: ctx.remote })

        // Stable first, volatile last. LLMRequestPrep emits these as separate
        // system messages so provider prefix caching (e.g. Anthropic cache_control
        // breakpoints on the first N system messages) survives reminder/todo/memory
        // churn: the volatile tail invalidates only itself.
        const stableParts: string[] = [
          ...envParts,
          ...(coenxSandboxBlock ? [coenxSandboxBlock] : []),
          PROMPT_DIVEEOI,
          ...(identityBlock ? [identityBlock] : []),
          ...(skillsBlock ? [skillsBlock] : []),
          PROMPT_EXCELLENCE,
          PROMPT_CALIBRATION,
          ...(anchorBlock ? [anchorBlock] : []),
          ...(autonomyBlock ? [autonomyBlock] : []),
          ...(tasksBlock ? [tasksBlock] : []),
        ]
        const volatileParts: string[] = [
          budgetHint,
          ...(remindersBlock ? [remindersBlock] : []),
          ...(todosBlock ? [todosBlock] : []),
          ...(btwBlock ? [btwBlock] : []),
          ...(memoryContext ? [memoryContext] : []),
        ]
        const parts: string[] = [...stableParts, ...volatileParts]

        return {
          parts,
          stableParts,
          volatileParts,
          btwDetected: btwResult.found,
          mentionedSkills: mentionResult.mentions.map((m) => m.name),
        }
      }),
    })
  }),
)

const locationServiceMapNode = LayerNode.make(LocationServiceMap.layer, [])
const contextBudgetNode = LayerNode.make(ContextBudget.layer, [])
const skillMentionsNode = LayerNode.make(SkillMentions.layer, [filesystem])

export const defaultLayer = layer.pipe(
  Layer.provide(Skill.defaultLayer),
  Layer.provide(LocationServiceMap.layer),
  Layer.provide(Reminders.defaultLayer),
  Layer.provide(SessionTodo.defaultLayer),
  Layer.provide(IdentityLoader.layer),
  Layer.provide(ContextBudget.layer),
  Layer.provide(SkillMentions.layer),
  Layer.provide(LayerNode.buildLayer(filesystem)),
  Layer.provide(SessionMemoryIntegration.defaultLayer),
)

export const node = LayerNode.make(layer, [
  Skill.node,
  locationServiceMapNode,
  Reminders.node,
  SessionTodo.node,
  IdentityLoader.node,
  contextBudgetNode,
  skillMentionsNode,
  SessionMemoryIntegration.node,
])

export * as SystemPrompt from "./system"
