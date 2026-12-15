import type { SettingsTree } from "@diveeoi/learning/settings/defaults"
import type { NativeEngineSetting } from "@diveeoi/learning/retrieve/native-engine"

export interface NativeEngineAvailability {
  binary?: string
  blockedUntil: number
}

export interface BookSearchEnginePolicy {
  engine: NativeEngineSetting
  useNative: boolean
}

/**
 * Keep the standalone book_search tool on the same native-vs-TypeScript
 * selection policy as prepareTargetedTurn. An available native binary owns
 * query embedding itself; otherwise the selected TS query encoder is used.
 */
export function resolveBookSearchEnginePolicy(
  settings: SettingsTree | undefined,
  native: NativeEngineAvailability,
  now = Date.now(),
): BookSearchEnginePolicy {
  const retrieval = (settings?.retrieval ?? {}) as Record<string, unknown>
  const configured = retrieval.engine
  const engine: NativeEngineSetting =
    configured === "native" || configured === "typescript" || configured === "auto" ? configured : "auto"

  return {
    engine,
    useNative: engine !== "typescript" && Boolean(native.binary) && now >= native.blockedUntil,
  }
}
