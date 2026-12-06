# Executive Summary and Severity Register

## Overall assessment

DiveeOI has a substantial feature set and generally sensible subsystem boundaries, but the investigation found defects at the boundaries between otherwise capable systems. The most serious issues concern identity, authorization, runtime packaging, and consistency rather than isolated algorithmic mistakes.

Voice Mode currently uses process-global mutable state and broadcast delivery in a way that can mix independent WebSocket clients. Targeted Learning's book tools do not consistently enforce the current session's attached-book scope. The packaged DiveeOI binary cannot reliably start the Voice gateway. TL also has mismatched thresholds, a student-model path mismatch, divergent retrieval paths, and grounding checks that can fail open. Coenx Video has artifact-path and tool-registration mismatches. Codex is comparatively mature, with remaining concerns concentrated in OAuth lifecycle and concurrency.

## Severity register

| Priority | Area | Finding | Consequence |
|---|---|---|---|
| Critical | Voice | Global session state and `sendToAll()` delivery | Cross-session transcript/audio leakage and state interference |
| Critical | TL | Book tools accept explicit IDs without consistent session-scope enforcement | Potential access to books not attached to the active session |
| High | Voice | Packaged startup rejects non-Bun `process.execPath` | Gateway unavailable in compiled application |
| High | Voice | Gateway direct WebSocket and optional-token boundary weaker than main server ticket route | Exposure if gateway is reachable directly |
| High | TL | Effective thresholds differ from intended/fallback assumptions | Retrieval quality and gating diverge from expected configuration |
| High | TL | Student artifact path differs from runtime lookup path | Student encoder may not load; fallback may be used |
| High | TL | `book_search` bypasses selected encoder/retrieval path | Inconsistent retrieval and unnecessary teacher-model work |
| High | TL | Grounding checks are limited and fail open on errors | Unverified output may be marked verified |
| High | Coenx | Packaged output path can fall outside instance file-serving scope | Render completes but UI cannot retrieve it |
| Medium | Coenx | Lesson tool does not use structured lesson builder | Advertised semantics differ from actual behavior |
| Medium | Coenx | Prompt mentions preview/reference tools absent from registry | Model may call unavailable tools |
| Medium | Codex | Fixed OAuth callback port and shared pending state | Concurrent login races and callback collisions |
| Medium | Codex | OAuth listener cleanup inconsistent on failure paths | Leaked listeners and failed retries |
| Medium | Codex | Configurable issuer not applied consistently | Custom issuer flow can partially fail |
| Medium | Core | Central prompt/session orchestration is highly coupled | Integration regressions are difficult to isolate |
| Medium | Core | Native sidecar staging contract is fragmented | Packaged app may omit or misplace runtime dependencies |

## Recommended order of work

1. Fix Voice connection isolation and gateway authentication.
2. Enforce session-attached book authorization in every TL book tool.
3. Unify TL retrieval configuration and resolve student artifact discovery.
4. Fix Voice packaged startup and settings propagation.
5. Correct Coenx artifact storage and align tool descriptions with registration.
6. Harden Codex OAuth lifecycle and concurrency.
7. Add cross-package and packaged-binary verification gates.

## Important limits

This report does not claim every deployment exposes the Voice gateway, that every user can exploit every identified path, or that all application routes have been audited. Some impact depends on deployment topology and surrounding middleware. Those dependencies should be verified, not treated as assumed mitigations.
