# DiveeOI evidence — 2026-12-01 session (laptop, via hcmli)

## Merge (the emphasized task)
- PR #11 `qa-completion` → `dev` **MERGED**: merge commit `4359952`, 2026-12-01T16:07:03Z (mergeable, Vercel preview context failing = non-blocking deploy preview).
- Remote branch `qa-completion` deleted after merge; laptop checkout pulled to `4359952`.
- Note: the repo has **no `main` branch** — `dev` is the default (origin/HEAD → dev); PRs #9 (voice-mode) and #10 (colab campaign) were already merged before this session.

## Voice — live stack + shots (this folder: voice-shots/)
Live stack on the laptop: server binary rebuilt from merged dev (`bun run script/build.ts --single --skip-embed-web-ui`, smoke test "DiveeOI 1.19.7"), voice gateway (`bun src/server.ts` on :4747, cloud-STT provider=mock), vite dev app on :3000 proxying /voice + /api.
- `live-1-voice-off.png` — **the voice (mic) button** in the real TL prompt input (`[data-action="prompt-voice"]`, icon mic/mic-active, prompt-input.tsx:1781).
- `live-0-session-view.png` — session view inside project dir.
- `live-2-listening.png` / `live-3-prompt-typed.png` / `live-5-session-final.png` — pill + composer states during the E2E.
- `e2e-result.json` — script dump (login via UI as j2scan, session create, pill state per tick, console errors).
- E2E status at cutoff: UI login ✓, session create ✓, mic button ✓, pill states rendered ✓ ("Voice: connecting…" loop observed); full mic→STT→LLM→TTS audio loop **not yet completed** — the app WS connect to `/voice/ws` stayed in "connecting…"; needs one more debugging pass (gateway logs + ticket flow) next session.

## J2 — live external-plugin scan (j2/)
- Mechanism: `packages/server/src/tool/registry.ts` `Glob.scanSync("{tool,tools}/*.{js,ts}")` over config directories (global config dir + `.opencode/` dirs up the project tree).
- Live run on the rebuilt server: `GET /experimental/tool?directory=<j2-project2>&provider=openrouter&model=nvidia/nemotron-3.5-lightning:free` → **TOOL-COUNT: 55**, including **`j2hello`** (TS default export) and **`j2bye_ping`** (JS named export) from `j2-project2/.opencode/tools/`. Evidence: `j2/j2-tools.json`.
- Checklist J2 can flip `[!]` → `[x]` (live scan + registration verified; unit-covered before).

## Colab ≥12 GB server typecheck (colab/)
- `colab run` (CPU runtime, **12 GB RAM**, 2 vCPU): clone dev → bootstrap → `bun run typecheck` in packages/server — **completed without OOM in ~72 s, exit 2, 41 type errors**.
- Errors by file: test/server/httpapi-exercise/index.ts 14, test/session/memory-integration.test.ts 8, src/control-plane/workspace.ts 5, src/provider/provider.ts 4, test/session/estimate.test.ts 3, test/session/watchdog-restart.test.ts 2, test/server/httpapi-targeted-learning.test.ts 2, test/session/memory-disabled-child.ts 1, + others (41 total `error TS`).
- Evidence: `colab/typecheck-errors.txt` (all error lines). This replaces the old "~19 pre-M1 debt, needs ≥12 GB" item with a measured current number.

## OpenRouter key rotation — BLOCKED (operator action)
- Current key still valid (free tier, usage 0; `nvidia/nemotron-3.5-lightning:free` → HTTP 200 live).
- Rotation attempt via `POST /api/v1/keys` → **401 Invalid API key**: the key has no provisioning/management scope. A new key must be minted in the OpenRouter dashboard (Settings → Keys) by the operator; then swap `provider.openrouter.options.apiKey` + `OPENROUTER_API_KEY` env and revoke the old one.

## Environment changes made on the laptop
- bun upgraded 1.4.4 → **1.4.5** (PR #11 raised the build requirement).
- `node_modules/.bun/make-fetch-happen@15.0.6.../node_modules/@npmcli/agent` symlink repaired → `../../../@npmcli+agent@4.0.2+2b91fc17bf64bdfd/node_modules/@npmcli/agent`.
- Server binary rebuilt at `packages/server/dist/@diveeoi/server-linux-x64/bin/diveeoi` (old Nov 19 binary had been wiped by the aborted multi-arch build; replaced by fresh single-target build).
- Live-instance config + scripts under `~/.cache/divee-voice/` (opencode.json with openrouter provider + nemotron/particle free models, start-stack.sh, e2e-voice.mjs, j2 fixtures, colab-typecheck.py).
