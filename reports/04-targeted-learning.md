# Targeted Learning: Retrieval, Authorization, Grounding, and Model Runtime

## 1. Assessment

Targeted Learning (TL) is an integrated retrieval-augmented learning subsystem. It combines document ingestion, OCR/parsing, hierarchical chunking, Arabic normalization, lexical and dense retrieval, fusion, grounding checks, and persistent book/session state. A Rust native retrieval sidecar and a smaller student query encoder are intended to reduce runtime cost.

The critical issue is book-level authorization: several book tools accept caller-supplied IDs without consistently checking that those books are attached to the active session. Other findings concern inconsistent retrieval behavior, a model artifact path mismatch, threshold drift, and grounding verification that can fail open.

## 2. Inspected source surface

- `packages/learning/src/service.ts`, `runtime.ts`
- `packages/learning/src/retrieve/hybrid.ts`, `native-engine.ts`, `gate.ts`
- `packages/learning/src/session/turn.ts`
- `packages/learning/src/grounding/verifier.ts`, `turn-state.ts`, `post.ts`
- `packages/learning/src/embed/query-encoder.ts`, `pipeline.ts`
- `packages/learning/src/settings/defaults.ts`, `schema.ts`
- `packages/learning/src/manifest/pinned.ts`
- `packages/server/src/tool/learning/`
- `packages/server/src/server/routes/instance/httpapi/handlers/targeted-learning.ts`

## 3. Architecture and data flow

Ingestion accepts PDF, DOCX, and text. Scanned PDFs can use OCR. Text is normalized, including Arabic normalization, and split into hierarchical chunks. Ingestion is resumable.

The store uses SQLite FTS5 for lexical retrieval and dense vectors for semantic retrieval. BGE-M3 embeddings use 1024 dimensions. Hybrid retrieval combines lexical and dense candidates with Reciprocal Rank Fusion (RRF), parent expansion, and a retrieval gate. A separate `books.db` supports book-oriented lookup and notes.

The query path supports a teacher embedding model and a smaller student query encoder. A Rust native retrieval sidecar accelerates retrieval. Grounding tracks retrieved evidence and performs citation/chunk and numeric checks after generation.

## 4. Findings

### TL-01: Book tools do not consistently enforce session-attached authorization

**Severity: Critical. Confidence: Confirmed source-level gap.** `book_search` accepts explicit `bookIds` from the caller instead of consistently intersecting them with books attached to the current session. `book_read_section`, `book_outline`, and `book_find_term` also accept explicit `bookId` values without an evident shared server-side scope check in the inspected path.

A tool allowlist only says that the tool may be invoked. It does not prove that a particular resource ID is authorized for the current session.

**Impact:** A caller may be able to query or read a book not attached to the active session, depending on surrounding data-access checks. At minimum, model-provided arguments select the resource without a consistent authorization gate.

**Fix:** Implement one shared authorization helper that loads the current session's attached book IDs and intersects every requested ID with that set. Apply it to search, section read, outline, term lookup, notes, and future book tools. Derive session identity from trusted server context, never a model-generated argument. Reject unauthorized IDs rather than broadening scope.

**Tests:** Session A has book A and session B has book B. Each tool must reject or return no data when A requests B and vice versa. Include mixed authorized/unauthorized lists and detached/deleted books.

### TL-02: Effective thresholds differ from intended thresholds

**Severity: High. Confidence: Confirmed defaults mismatch.** `packages/learning/src/settings/defaults.ts` resolves `minDenseScore: 0.5` and `minFusedScore: 0.1`. The turn path contains fallback assumptions of `0.7` and `0.030`, but `withDefaults()` populates the values first, so those fallback values do not take effect.

**Impact:** Candidate acceptance and retrieval gating differ from the thresholds maintainers may believe are active. The quality effect should be measured against a representative query set.

**Fix:** Define canonical threshold constants/configuration, remove duplicate fallback literals, test resolved defaults and overrides, and expose effective values in diagnostics.

### TL-03: Student artifact path does not match runtime lookup path

**Severity: High. Confidence: Confirmed mismatch in inspected environment.** The query encoder expects a `divee-query-student` directory under the configured TL model directory (or its documented default). The promoted artifact inspected on disk was `~/Documents/Projects/diveeoi-artifacts/models/student-v3b-runtime/`. The runtime model directory had BGE-M3 files but no expected `divee-query-student` installation. `DIVEE_STUDENT_MODEL_DIR` was unset during the earlier inspection.

**Impact:** The student encoder may not be discovered. Runtime can fall back to teacher BGE-M3 or another fallback, changing memory use, latency, and potentially retrieval behavior.

**Fix:** Establish one artifact contract: install the promoted artifact into the exact expected runtime path, or resolve it directly from the artifact registry. Validate required files and metadata at startup. Report which encoder is active and why fallback occurred.

### TL-04: `book_search` bypasses the selected encoder/retrieval engine

**Severity: High. Confidence: Confirmed source divergence.** The normal TL turn path uses `prepareQueryEncoder()` and the selected encoder/runtime. `book_search` imports and calls teacher `embed()` directly and uses hardcoded thresholds.

**Impact:** The same query can behave differently depending on whether it is asked through a normal learning turn or the book tool. The book tool may initialize/use the teacher model even when the student encoder is configured.

**Fix:** Extract one shared query-embedding/retrieval service. Every retrieval entry point should use the same encoder selection, normalization, thresholds, readiness checks, and diagnostics unless a documented requirement explicitly says otherwise.

### TL-05: Grounding verifier does not semantically validate every claim

**Severity: High. Confidence: Confirmed implementation limitation.** `grounding/post.ts` checks structural relationships such as citation chunk existence/recent retrieval and some numeric claims. The post-answer integration constructs citations with `chunkId` but does not pass quoted evidence spans in a way that enables meaningful quote-to-source matching. This is not a semantic proof that every factual statement is supported by its citation. `requireCitations` is only triggered for longer answers (over roughly 240 characters) in the inspected logic.

**Impact:** A structurally valid citation may not support the sentence that references it. Short factual answers can avoid citation requirements.

**Fix:** Describe the current system as evidence-integrity checks unless semantic entailment is implemented. Track claim-to-evidence spans or structured claims. Test unsupported claims, mismatched citations, numeric fabrication, valid paraphrases, and short factual answers.

### TL-06: Grounding verification fails open on verifier/DB errors

**Severity: High. Confidence: Confirmed error-handling behavior.** The grounding integration catches verifier import/database errors and returns a result equivalent to verified success (`verified: true`) in the inspected path.

**Impact:** A verifier outage or programming error can mark an answer verified even though verification did not complete. This reverses the meaning of the status.

**Fix:** Use explicit outcomes such as `verified`, `failed`, and `not_checked`. A verifier exception must never return verified success. If availability requires returning the answer, expose “verification unavailable” and record the failure.

### TL-07: Default grounding mode is `flag`, not `retry`

**Severity: Medium. Confidence: Confirmed default.** The default grounding mode is `flag`, so a failed check can be recorded without automatically asking the model to repair the answer.

**Impact:** Users may expect correction when the default behavior only annotates. This can be acceptable, but UI language and product claims must match.

**Recommendation:** Decide explicitly whether default behavior should flag or retry. If flag remains the default, make the status and limitations visible.

### TL-08: Rust artifact validation is weaker than TypeScript validation

**Severity: Medium. Confidence: Confirmed validation asymmetry.** Rust manifest/promotion validation is weaker than the TypeScript `studentStatus` validation. There are therefore two definitions of a valid/promoted student artifact.

**Impact:** An artifact may pass one path and fail another, or appear promoted without all runtime-required files/metadata.

**Fix:** Define one manifest schema and shared test vectors. Rust and TypeScript must enforce required fields, file presence, dimensions, checksums, and compatibility constraints consistently.

## 5. Test evidence

- Full `packages/learning` Bun tests: **passed**, exit 0, approximately 73 seconds.
- `bun run typecheck`: **passed**.
- Rust retrieval tests: **17 passed**.
- Native retrieval smoke verification: `NATIVE-RETRIEVAL-OK`.
- `cargo fmt --check` and `cargo clippy -- -D warnings`: **failed** in the earlier native retrieval check.

Passing package tests do not prove cross-session book authorization, consistent retrieval entry points, or that the promoted student model is loaded in packaged runtime.

## 6. Acceptance criteria

No book tool accesses a book not attached to the authenticated session. All retrieval entry points report and use the same selected encoder and thresholds. Startup reports student model loaded/unavailable/disabled. Grounding exceptions never produce verified success. Citation tests cover short and long answers. Rust and TypeScript agree on valid and invalid artifacts.
