# Coenx Phase 0 — verifier and browser proof

**Captured:** 2026-12-12 12:42 EET
**Repository:** `/home/ababado/DiveeOI-ai-learning-update`
**Branch:** `task/voice-browser-e2e`

## Verification boundary

- The verifier reads the requested `.coenx4` bytes once and computes SHA-256 for the exact archive.
- It extracts `composition.json` from those same bytes and records a separate source SHA-256.
- Validation runs against a private, byte-for-byte temporary snapshot, not a mutable user path. Temporary files are removed after validation.
- Missing/malformed/invalid results fail closed. Filesystem paths are sanitized from diagnostics while useful ZIP/CRC errors remain visible.
- The server only emits `VERIFIED-OK` when every required gate is explicitly true. The current `.coenx4` path can prove archive hash, source hash, and structural validation; engine versions, capability evidence, test evidence, runtime playback, and artifact-specific app preview are not yet wired. Therefore valid packages remain `VERIFYING` rather than being promoted prematurely.
- The app viewer labels its immediate preview `DRAFT` and exposes `data-verification-state="DRAFT"`. It does not claim that preview mounting is verification.

## Current verification gates

| Gate | Current state | Evidence |
|---|---|---|
| Exact artifact SHA-256 | PASS | Hash is computed from the bytes validated. |
| Embedded composition SHA-256 | PASS | Hash is computed from `composition.json` extracted from those same bytes. |
| Container structure/schema | PASS when validator returns explicit `ok: true` | Real container validator runs against immutable snapshot. |
| Engine versions | PENDING | Not yet attached to artifact verification record. |
| Capability compatibility | PENDING | Capability registry reconciliation is COX-0.4. |
| Test evidence | PENDING | Per-artifact verification evidence ledger is not implemented. |
| Runtime playback | PENDING | Requires artifact-specific runtime execution gate. |
| App preview | PENDING | Current app smoke uses a mocked SDK file response; real file endpoint integration is still open. |

## Regression and browser evidence

| Check | Result |
|---|---|
| Coenx package typecheck (`bun run typecheck`) | PASS |
| Server typecheck (`bun run typecheck`) | PASS |
| App typecheck (`bun run typecheck`) | PASS |
| Coenx full package tests | PASS; 169 passed, 0 failed, 571 assertions, 23 files (same source package after the native typing fix) |
| Packed `.coenx4` browser reader | 2 passed, 0 failed, 10 assertions |
| Interactive browser runtime (Canvas + SVG) | 2 passed, 0 failed, 26 assertions |
| Server verifier + output-path regressions | 16 passed, 0 failed, 34 assertions |
| App-side viewer smoke | 1 passed, 0 failed, 7 assertions |

The verifier negative fixtures cover malformed composition/schema, missing artifact, missing standalone player runtime, missing manifest media, CRC/decompression corruption, and changed source bytes producing different archive/source hashes. Gate tests prove that a partial preview remains `VERIFYING` and that `VERIFIED-OK` requires every named gate to be explicitly true.

## Scope and remaining limitations

- The app-side test builds a real packed `.coenx4`, feeds its base64 bytes through the app file-read adapter, uses the real browser container decoder, and asserts runtime mounting. Its SDK response is mocked; it is not proof of the live server file endpoint or compiled-server behavior.
- The current server verifier intentionally leaves five independent gates pending. Do not describe any `.coenx4` as fully verified until those gates are implemented and their evidence is persisted against the exact hashes.
- COX-0.4 canonical tool/docs/skills/capability reconciliation remains open.
- COX-0.5 session artifact storage, BunFS boundary, and OS-backed sandbox remain open.
- COX-0.6 real session file endpoint, compiled-server path, and artifact-specific app preview/verification integration remain open.
