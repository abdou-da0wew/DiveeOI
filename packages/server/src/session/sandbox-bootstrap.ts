import PROMPT_COENX_SANDBOX from "./prompt/coenx-sandbox.txt"

export function coenxSandboxBootstrap(input: { platform: string; remote: unknown }): string | undefined {
  if (input.platform !== "linux" || input.remote) return undefined
  return PROMPT_COENX_SANDBOX.trim()
}
