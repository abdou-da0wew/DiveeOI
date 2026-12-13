export const DEFAULT_VOICE_GATEWAY_URL = "http://127.0.0.1:4747"
const MIN_BRIDGE_TOKEN_LENGTH = 32

function isLoopbackHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
  if (host === "localhost" || host === "::1") return true

  const octets = host.split(".")
  if (octets.length !== 4 || octets.some((octet) => !/^\d{1,3}$/.test(octet))) return false
  const values = octets.map(Number)
  return values.every((value) => value >= 0 && value <= 255) && values[0] === 127
}

export interface VoiceGatewayConfig {
  url: URL
  bridgeToken: string
  external: boolean
}

export function resolveVoiceGatewayConfig(
  env: Record<string, string | undefined>,
  generatedToken: string,
): VoiceGatewayConfig {
  const configuredURL = env.VOICE_GATEWAY_URL
  const external = configuredURL !== undefined
  const url = new URL(configuredURL ?? DEFAULT_VOICE_GATEWAY_URL)

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("VOICE_GATEWAY_URL must use HTTP or HTTPS")
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("VOICE_GATEWAY_URL must not contain credentials, query parameters, or a fragment")
  }
  if (url.pathname !== "/") {
    throw new Error("VOICE_GATEWAY_URL must not contain a path; the gateway serves routes from its origin")
  }
  if (!isLoopbackHost(url.hostname) && url.protocol !== "https:") {
    throw new Error("a non-loopback VOICE_GATEWAY_URL must use HTTPS")
  }

  const configuredToken = env.VOICE_BRIDGE_TOKEN
  if (configuredToken !== undefined && configuredToken.length < MIN_BRIDGE_TOKEN_LENGTH) {
    throw new Error(`VOICE_BRIDGE_TOKEN must contain at least ${MIN_BRIDGE_TOKEN_LENGTH} characters`)
  }
  if (external && !configuredToken) {
    throw new Error("VOICE_BRIDGE_TOKEN is required when VOICE_GATEWAY_URL is configured")
  }
  if (generatedToken.length < MIN_BRIDGE_TOKEN_LENGTH) {
    throw new Error("the generated voice bridge token is not sufficiently strong")
  }

  return {
    url,
    bridgeToken: configuredToken || generatedToken,
    external,
  }
}

const INHERITED_ENV_KEYS = [
  "PATH",
  "HOME",
  "USERPROFILE",
  "SYSTEMROOT",
  "WINDIR",
  "TMP",
  "TEMP",
  "TMPDIR",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_RUNTIME_DIR",
  "LD_LIBRARY_PATH",
  "DYLD_LIBRARY_PATH",
  "ORT_DYLIB_PATH",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "CURL_CA_BUNDLE",
  "LANG",
  "LC_ALL",
  "TZ",
  "DIVEEOI_VOICE_DATA_DIR",
  "DIVEEOI_VOICE_NATIVE_BIN",
  "DIVEEOI_VOICE_MODELS_DIR",
  "DIVEEOI_VOICE_LIB_DIR",
  "DIVEEOI_VOICE_CACHE_DIR",
  "VOICE_STT_MODELS",
  "VOICE_CLOUD_STT_PROVIDER",
  "VOICE_CLOUD_STT_BASE_URL",
  "VOICE_CLOUD_STT_MODEL",
  "VOICE_CLOUD_STT_API_KEY_ENV",
] as const

const RESERVED_API_KEY_NAMES = new Set<string>(INHERITED_ENV_KEYS)

export function createVoiceGatewayChildEnvironment(
  inherited: Record<string, string | undefined>,
  config: VoiceGatewayConfig,
): Record<string, string> {
  const env: Record<string, string> = {}

  for (const key of INHERITED_ENV_KEYS) {
    const value = inherited[key]
    if (value !== undefined) env[key] = value
  }

  // A child receives only the one cloud-STT credential explicitly selected by
  // the administrator, never the main server's full environment.
  const apiKeyName = inherited.VOICE_CLOUD_STT_API_KEY_ENV
  if (
    apiKeyName &&
    /^[A-Z][A-Z0-9_]{0,127}$/.test(apiKeyName) &&
    !RESERVED_API_KEY_NAMES.has(apiKeyName) &&
    apiKeyName !== "VOICE_HOST" &&
    apiKeyName !== "VOICE_PORT" &&
    apiKeyName !== "VOICE_BRIDGE_TOKEN" &&
    inherited[apiKeyName]
  ) {
    env[apiKeyName] = inherited[apiKeyName]!
  }

  env.VOICE_HOST = "127.0.0.1"
  env.VOICE_PORT = config.url.port || "4747"
  env.VOICE_BRIDGE_TOKEN = config.bridgeToken
  return env
}
