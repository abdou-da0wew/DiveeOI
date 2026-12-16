import { CompositionMigrationError, migrateCompositionToLatest } from "../model/migrate-composition-v2"
import type { VideoCompositionV2 } from "../model/types-v2"
import { compileCmlProjectV1, type CmlProjectSource } from "./compiler"
import { compileCmlProjectV2 } from "./compiler-v2"
import { parseCmlMarkup } from "./markup"

/** Compile any supported CML dialect to the latest canonical composition schema. */
export function compileCmlProject(source: CmlProjectSource): VideoCompositionV2 {
  const version = parseCmlMarkup(source.markup).attributes.version
  if (version === "2") return compileCmlProjectV2(source)
  if (version !== undefined && version !== "1") {
    const numericVersion = Number(version)
    if (!Number.isInteger(numericVersion)) {
      throw new CompositionMigrationError("invalid-version", version, "CML version must be an integer")
    }
    throw new CompositionMigrationError(
      "unsupported-version",
      numericVersion,
      "unsupported CML version " + version + "; supported versions: 1, 2",
    )
  }
  return migrateCompositionToLatest(compileCmlProjectV1(source))
}

export * as LatestCmlCompiler from "./compiler-latest"
