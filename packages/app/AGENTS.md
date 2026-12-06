## Priorities

- Prioritise, in this order: stability, simplicity, performance.
- Before changing session or timeline code, record a production benchmark baseline and compare it after the change.

## Debugging

- NEVER try to restart the app, or the server process, EVER.

## Local Dev

- Run the backend and app dev servers separately.
- Backend (from `packages/server`): `bun run --conditions=browser ./src/main.ts` (default port 4097, set via `PORT` env var)
- App (from `packages/app`): `bun dev -- --port 4444`
- Open `http://localhost:4444` to verify UI changes (it targets the backend at `http://localhost:4097` by default (`VITE_DIVEEOI_SERVER_PORT` overrides it)).

## SolidJS

- Always prefer `createStore` over multiple `createSignal` calls

## Tool Calling

- ALWAYS USE PARALLEL TOOLS WHEN APPLICABLE.

## Browser Automation

Use `agent-browser` for web automation. Read the installed `core` skill before browser work and the `dogfood` skill for exploratory QA. Run `agent-browser --help` for all commands.

Manual browser testing is required for user-visible UI changes after fixes; automated tests alone do not complete UI verification. Use a named session, interact with the actual UI, verify persistence and error states, capture screenshots, and record the result in `WORKLOG.md` or `docs/qa/`. For settings and credential flows, use a local test server with isolated XDG data/config directories, never the live instance or real provider credentials.

Core workflow:

1. `agent-browser open <url>` - Navigate to page
2. `agent-browser snapshot -i` - Get interactive elements with refs (@e1, @e2)
3. `agent-browser click @e1` / `fill @e2 \"text\"` - Interact using refs
4. Re-snapshot after page changes

## Current DiveeComposer incident handoff (2026-11-02)

For work involving provider authentication, model catalogues, model selection, Composer routing, or Models settings, read the repository-root `COMPOSER_INCIDENT_HANDOFF.md` for the historical incident analysis and `CONTEXT.md` / `RELEASE_HANDOFF_2026-11-06.md` for the current source/runtime and verification boundary. Preserve the strict free-only and context-fit guarantees. A display-only Composer catalogue entry must never be routed to an LLM request. Do not infer deployment provenance from the current source HEAD.


## Remote Sessions UI

- Settings → Remote Sessions manages server-side SSH profiles; browser code must never receive saved passwords, passphrases, or private-key contents.
- The session-header remote dialog only selects a saved profile and working directory; attachment persists the profile reference to session metadata.
- Keep accessible names on custom SelectV2 controls and connect each TextInputV2 label to the actual input id.
- Remote browser regressions live in `e2e/smoke/remote-sessions.spec.ts` and `e2e/smoke/remote-session-attach.spec.ts`. Playwright's default backend proxy port is 4097; use `VITE_DIVEEOI_SERVER_HOST` / `VITE_DIVEEOI_SERVER_PORT` in its web server environment.

## Voice and Coenx UI boundaries

- Keep voice transcription draft-first. A partial hypothesis is provisional; only an explicitly accepted final/draft should enter the session prompt flow.
- Keep manual Hear and interruption behavior accessible; do not silently auto-send speech because STT finalized.
- Treat WebSocket ticket/session ownership as a server contract. UI state is not authorization, and global gateway broadcasts must not be assumed to be session-private.
- Standard MP4 preview and interactive Coenx project tabs are separate output types. Verify session-file reachability when changing export/preview behavior.

See docs/research/FEATURE_STATUS_2026-12-04.md for current integration findings.
