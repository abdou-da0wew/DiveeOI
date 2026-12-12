# Coenx Phase 0 — session artifact and file-path audit

**Captured:** 2026-12-12 13:12 EET
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`
**Branch:** `task/voice-browser-e2e`

## Executive result

COX-0.5.4 is complete as an audit. The current product uses workspace-relative file paths and a shared file endpoint, not a session artifact catalog. Server and DB output paths have containment/permission mechanisms; the server QA inputs were additionally restricted to the active project. The endpoint is active and can serve binary `.coenx4` data to the app, but it does not provide stable artifact IDs, virtual mount paths, retention metadata, quotas, or a compiled-server E2E proof.

## Coenx output and input paths

### Server-agent tool path flow

- Export/pack/lesson outputs are written under the active project's `renders/` directory. Tool metadata returns `outputPath` relative to the instance directory; the app's side-tab bridge consumes that path.
- The existing `resolveCoenxOutputDirectories` helper canonicalizes the instance/worktree roots, verifies containment, rejects virtual `/$bunfs` roots, resolves `renders/` through `realpath`, and rejects a renders symlink that escapes the project. Existing regression fixtures cover external and sibling-project symlinks and preflight behavior.
- `coenx_video_make_audio` also writes under `renders/` and returns a relative path.
- `coenx_video_check_frame`, `coenx_video_check_video`, `coenx_video_check_audio`, and `coenx_video_verify` previously accepted an arbitrary absolute path or instance-relative path via `absFromInstance`. They now use `resolveCoenxInputPath`, which rejects lexical traversal, absolute paths outside the project, symlink escapes, missing/non-file inputs, and `/$bunfs` paths. Absolute paths are accepted only when their canonical target remains inside the active project.
- The scoped input/output path helper and regressions live in `packages/server/src/tool/coenx-video-paths.ts` and `packages/server/test/tool/coenx-video-paths.test.ts`.

### DB session-runner tool path flow

- DB export/pack resolve output paths through `LocationMutation.resolve`, request the appropriate edit permission, write to `target.canonical`, and return `target.resource` to the tool caller.
- DB file access is rooted in the active `Location`. `FileSystem.resolve` checks lexical containment, resolves the real path, and checks real-path containment before reading. This rejects symlink escapes as well as `..` traversal.
- DB preview returns preview content; it is not a persistent artifact-catalog entry.

## File endpoint and app viewer

- `FileApi` is included in `InstanceHttpApi` (`packages/server/src/server/routes/instance/httpapi/api.ts`). Its `fileHandlers` are imported and provided in the active HTTP API server layer (`server.ts`); this is not an orphaned route declaration.
- `FileApi.content` checks that the requested path is inside the instance directory, then reads through the rooted `FileSystem` service. Text files return text; binary files return base64 content with a MIME type.
- The file-list response includes both a relative path and an absolute host path. The content response does not need the absolute path. The absolute list field is a host-path exposure to remove or virtualize when the mount/catalog contract is implemented.
- `VideoSidePanelBridge` watches completed `coenx_video_export`, `coenx_video_pack`, and `coenx_video_lesson` tool parts, reads `metadata.outputPath`, and opens a video tab.
- `CoenxInteractivePanel` reads the relative path through `client.file.read`, decodes the `.coenx4` payload with the browser container reader, and mounts `mountInteractivePlayer` directly. The component smoke test uses a mocked SDK file response; it does not yet exercise the live FileApi route.

## BunFS and storage findings

- No BunFS writer/provider or code that creates `/$bunfs` paths was found in the inspected server/DB/app source paths. The Coenx path helper explicitly rejects virtual BunFS roots and inputs rather than writing to them.
- This source audit is not proof that every compiled-binary context is free of BunFS path creation. COX-0.6.4 and COX-0.5.12 still require Bun-development and compiled-server tests.
- There is no session artifact catalog in the audited flow. Outputs are identified by workspace-relative `outputPath`; there is no stable artifact ID, virtual path, persisted SHA-256, MIME/size record, source/tool/session provenance, creation timestamp, or retention state. The verifier computes archive/source hashes, but does not persist them in a catalog.
- Approved virtual mounts (`/workspace`, `/inputs`, `/artifacts`, `/docs`, `/tmp`), per-session mount lifecycle, attachment read-only permissions, quotas, cleanup/recovery and OS-backed command isolation are not implemented by this audit.

## Verification evidence

- Server typecheck (`bun run typecheck`): PASS.
- Combined server verifier/path/inventory regressions: 24 passed, 0 failed, 56 assertions.
- Path tests include canonical in-project inputs, absolute in-project inputs, traversal, outside absolute paths, symlink escapes, missing files, BunFS paths, renders symlink escapes, and preflight non-creation.
- App viewer smoke: 1 passed, 7 assertions; it uses a real packed `.coenx4` and real browser decoder/runtime mount, but a mocked SDK response.

## COX status

- COX-0.5.4: DONE — current output paths, file endpoints, BunFS references and Coenx tool paths were audited.
- COX-0.5.8: PARTIAL — Coenx input/output path normalization and symlink containment are covered; mount permissions, quotas, and cleanup/recovery remain open.
- COX-0.6.3: DONE — app viewer mounts the shared runtime directly in the side tab; it does not nest a standalone player.
- COX-0.6.5: DONE — preview remains visibly DRAFT while the server verifier reports VERIFYING until every required gate is satisfied.
- COX-0.5.5 through COX-0.5.12 and COX-0.6.1, .2, .4, .6 remain open.
