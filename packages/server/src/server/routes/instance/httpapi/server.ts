import { Config as EffectConfig, Context, Effect, Layer } from "effect"
import { HttpApiBuilder, OpenApi } from "effect/unstable/httpapi"
import { HttpClient, HttpMiddleware, HttpRouter, HttpServer, HttpServerResponse } from "effect/unstable/http"
import * as Socket from "effect/unstable/socket/Socket"
import { FSUtil } from "@diveeoi/db/fs-util"
import { CrossSpawnSpawner } from "@diveeoi/db/cross-spawn-spawner"
import * as Observability from "@diveeoi/db/observability"
import { Config } from "@/config/config"
import { PluginPtyEnvironment } from "@/plugin/pty-environment"
import { SessionMemoryIntegration } from "@/session/memory"
import { MemoryScheduler } from "@/session/memory-scheduler"
import { ToolRegistry } from "@/tool/registry"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { MoveSession } from "@diveeoi/db/control-plane/move-session"
import { defaultLayer as AdaptiveResourceDefaultLayer } from "@diveeoi/db/adaptive"
import { LayerNode } from "@diveeoi/db/effect/layer-node"
import { lazy } from "@/util/lazy"
import { CorsConfig, isAllowedCorsOrigin, type CorsOptions } from "@diveeoi/api/cors"
import { serveUIEffect } from "@/server/shared/ui"
import { ServerAuth } from "@/server/auth"
import { InstanceHttpApi, RootHttpApi } from "./api"
import { Api } from "@diveeoi/api/api"
import { JwtAuth } from "@diveeoi/api/middleware/jwt"
import { PublicApi } from "./public"
import {
  authorizationLayer,
  authorizationRouterMiddleware,
  ptyConnectAuthorizationLayer,
  serverAuthorizationLayer,
} from "./middleware/authorization"
import { EventApi } from "./groups/event"
import { PtyConnectApi } from "./groups/pty"
import { eventHandlers } from "./handlers/event"
import { configHandlers } from "./handlers/config"
import { controlHandlers } from "./handlers/control"
import { controlPlaneHandlers } from "./handlers/control-plane"
import { experimentalHandlers } from "./handlers/experimental"
import { fileHandlers } from "./handlers/file"
import { artifactHandlers } from "./handlers/artifact"
import { globalHandlers } from "./handlers/global"
import { instanceHandlers } from "./handlers/instance"
import { mcpHandlers } from "./handlers/mcp"
import { permissionHandlers } from "./handlers/permission"
import { projectHandlers } from "./handlers/project"
import { projectCopyHandlers } from "./handlers/project-copy"
import { providerHandlers } from "./handlers/provider"
import { ptyConnectHandlers, ptyHandlers } from "./handlers/pty"
import { questionHandlers } from "./handlers/question"
import { sessionHandlers } from "./handlers/session"
import { targetedLearningHandlers } from "./handlers/targeted-learning"
import { Features } from "@/features"
import { memoryExtractRoute } from "./handlers/memory"
import { remoteProbeRoute } from "./handlers/remote"
import { syncHandlers } from "./handlers/sync"
import { themeRoute as rawThemeRoute } from "./handlers/themes"
import { voiceListenRoute, voiceProxyRoute, voiceWsRoute } from "./handlers/voice"
import { tuiHandlers } from "./handlers/tui"
import { workspaceHandlers } from "./handlers/workspace"
import { handlers } from "@diveeoi/api/handlers"
import { schemaErrorLayer as v2SchemaErrorLayer } from "@diveeoi/api/middleware/schema-error"
import { taskServiceLayer } from "./task-service-layer"
import { AppServices } from "@/app-services"
import { TaskRunner } from "@/task/runner"
import { AgentTask } from "@/task/task"
import { TaskGenerator } from "@/task/generator"
import { instanceContextLayer } from "./middleware/instance-context"
import { workspaceRoutingLayer } from "./middleware/workspace-routing"
import { disposeMiddleware, traceMiddleware } from "./lifecycle"
import { memoMap } from "@diveeoi/db/effect/memo-map"
import { compressionLayer } from "./middleware/compression"
import { corsVaryFix } from "./middleware/cors-vary"
import { errorLayer } from "./middleware/error"
import { fenceLayer } from "./middleware/fence"
import { schemaErrorLayer } from "./middleware/schema-error"
import { targetedLearningDiagnosticsLayer } from "./middleware/targeted-learning-diagnostics"

export const context = Context.makeUnsafe<unknown>(new Map())

const cors = (corsOptions?: CorsOptions) =>
  HttpRouter.middleware(
    HttpMiddleware.cors({
      allowedOrigins: (origin) => isAllowedCorsOrigin(origin, corsOptions),
      maxAge: 86_400,
      credentials: true,
    }),
    { global: true },
  )

// Route tree:
// - rootApiRoutes: typed /global/* and control routes; auth is declared by RootHttpApi.
// - eventApiRoutes: typed SSE route with instance routing context and its existing API contract.
// - ptyConnectApiRoutes: typed WebSocket upgrade route with ticket-aware auth.
// - instanceApiRoutes: remaining typed instance routes.
// - uiRoute: raw catch-all fallback; auth is router middleware so public static assets can bypass it.
const authOnlyRouterLayer = authorizationRouterMiddleware.layer.pipe(Layer.provide(ServerAuth.Config.defaultLayer))
const httpApiAuthLayer = authorizationLayer.pipe(Layer.provide(ServerAuth.Config.defaultLayer))
const ptyConnectHttpApiAuthLayer = ptyConnectAuthorizationLayer.pipe(Layer.provide(ServerAuth.Config.defaultLayer))
const serverHttpApiAuthLayer = serverAuthorizationLayer.pipe(Layer.provide(ServerAuth.Config.defaultLayer))
const workspaceRoutingLive = workspaceRoutingLayer.pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal))
const rootApiRoutes = HttpApiBuilder.layer(RootHttpApi).pipe(
  Layer.provide([controlHandlers, controlPlaneHandlers, globalHandlers]),
  Layer.provide(schemaErrorLayer),
  Layer.provide(httpApiAuthLayer),
)
const eventApiRoutes = HttpApiBuilder.layer(EventApi).pipe(
  Layer.provide(eventHandlers),
  Layer.provide([httpApiAuthLayer, workspaceRoutingLive, instanceContextLayer]),
)
const ptyConnectApiRoutes = HttpApiBuilder.layer(PtyConnectApi).pipe(
  Layer.provide(ptyConnectHandlers),
  Layer.provide([ptyConnectHttpApiAuthLayer, workspaceRoutingLive, instanceContextLayer]),
)
const instanceApiRoutes = HttpApiBuilder.layer(InstanceHttpApi).pipe(
  Layer.provide([
    configHandlers,
    experimentalHandlers,
    fileHandlers,
    artifactHandlers,
    instanceHandlers,
    mcpHandlers,
    projectHandlers,
    projectCopyHandlers,
    ptyHandlers,
    questionHandlers,
    permissionHandlers,
    providerHandlers,
    sessionHandlers,
    syncHandlers,
    tuiHandlers,
    workspaceHandlers,
    targetedLearningHandlers,
  ]),
)

const instanceRoutes = instanceApiRoutes.pipe(
  Layer.provide([httpApiAuthLayer, workspaceRoutingLive, instanceContextLayer, schemaErrorLayer]),
)
const serverRoutes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(handlers),
  Layer.provide(taskServiceLayer),
  Layer.provide(PluginPtyEnvironment.layer),
  Layer.provide([serverHttpApiAuthLayer, v2SchemaErrorLayer]),
)

// `OpenApi.fromApi` is non-trivial; defer until /doc is actually hit so
// processes that never serve it (CLI, scripts) don't pay at module load.
// `HttpServerResponse.jsonUnsafe` runs JSON.stringify eagerly, so caching
// the response also caches the serialized body — every /doc request reuses
// the same Uint8Array instead of re-stringifying the spec.
const docResponse = lazy(() => HttpServerResponse.jsonUnsafe(OpenApi.fromApi(PublicApi)))

const docRoute = HttpRouter.use((router) => router.add("GET", "/doc", () => Effect.succeed(docResponse()))).pipe(
  Layer.provide(authOnlyRouterLayer),
)

const uiRoute = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const client = yield* HttpClient.HttpClient
    const flags = yield* RuntimeFlags.Service
    yield* router.add("*", "/*", (request) =>
      serveUIEffect(request, { fs, client, disableEmbeddedWebUi: flags.disableEmbeddedWebUi }),
    )
  }),
).pipe(Layer.provide(authOnlyRouterLayer))

const themeRoute = rawThemeRoute.pipe(Layer.provide(authOnlyRouterLayer))

// Voice gateway mount (packages/voice): authed listen + HTTP proxy, and the
// ticket-validated WS route (browsers cannot send auth headers on upgrade).
const voiceListenRouteLive = voiceListenRoute.pipe(Layer.provide(authOnlyRouterLayer))
const voiceProxyRouteLive = voiceProxyRoute.pipe(Layer.provide(authOnlyRouterLayer))

type RouteRequirements =
  | HttpRouter.HttpRouter
  | HttpRouter.Request<"Error", unknown>
  | HttpRouter.Request<"GlobalError", unknown>
  | HttpRouter.Request<"Requires", unknown>
  | HttpRouter.Request<"GlobalRequires", never>

const app = LayerNode.group([
  // The application services live in one place so that workers running inside the server
  // (the task runner, the task generator) can depend on the same set the routes get.
  ...AppServices.serviceNodes,
  TaskRunner.node,
  AgentTask.node,
  TaskGenerator.node,
])

export function createRoutes(
  corsOptions?: CorsOptions,
): Layer.Layer<never, EffectConfig.ConfigError, RouteRequirements> {
  return Layer.mergeAll(
    rootApiRoutes,
    eventApiRoutes,
    ptyConnectApiRoutes,
    instanceRoutes,
    serverRoutes,
    docRoute,
    themeRoute,
    memoryExtractRoute,
    remoteProbeRoute,
    voiceListenRouteLive,
    voiceWsRoute,
    voiceProxyRouteLive,
    uiRoute,
  ).pipe(
    Layer.provide([
      // Auth middleware is built on multiple route trees; provide one shared JWT service to all of them.
      JwtAuth.defaultLayer,
      errorLayer,
      compressionLayer,
      corsVaryFix,
      targetedLearningDiagnosticsLayer,
      fenceLayer,
      cors(corsOptions),
      MoveSession.defaultLayer,
      HttpServer.layerServices,
      AdaptiveResourceDefaultLayer,
    ]),
    Layer.provide(LayerNode.buildLayer(app)),
    Layer.provideMerge(LayerNode.buildLayer(SessionMemoryIntegration.node)),
    Layer.provideMerge(LayerNode.buildLayer(ToolRegistry.node)),
    // ToolRegistry's lazily-initialized tools (P6 machine tools, skill,
    // apply_patch) require ChildProcessSpawner / FSUtil at init; without them
    // the experimental tool-ID route fails with "Service not found:
    // effect/process/ChildProcessSpawner" (HTTP API exercise effect mode,
    // RELEASE_HANDOFF_2026-11-03.md §5/§6).
    Layer.provideMerge(FSUtil.defaultLayer),
    Layer.provideMerge(CrossSpawnSpawner.defaultLayer),
    Layer.provide(Layer.succeed(CorsConfig)(corsOptions)),
    Layer.provide(Observability.layer),
  ) as Layer.Layer<never, EffectConfig.ConfigError, RouteRequirements>
}

export const routes = createRoutes()

export const webHandler = lazy(() =>
  HttpRouter.toWebHandler(routes, {
    disableLogger: true,
    memoMap,
    middleware: (effect) => disposeMiddleware(traceMiddleware(effect)),
  }),
)

export * as HttpApiApp from "./server"
