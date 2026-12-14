# Physics benchmark result archive

`physics-matrix-rotated-2026-12-14T00-07-50.542Z.json` is the accepted COX-2.2/2.3 comparison. It is the four-round, per-candidate-process-isolated, order-rotated run used by the evidence report. It explicitly distinguishes native snapshot restore verification (`true`) from candidates without a native restore implementation (`null`).

`diagnostic/` retains earlier, non-acceptance runs for auditability. They are not interchangeable with the accepted matrix:

- `22-04-08` used `box2d3-wasm@5.2.0`, which pins Box2D 3.2.0 rather than 3.1.0. Its Box2D row is excluded from the 3.1 comparison.
- `23-19-05` is a targeted one-repetition Box2D joint adapter smoke test, not a full-corpus matrix.
- `23-20-27` and `23-23-53` were combined-process runs with cross-candidate module residency and earlier checkpoint-capture behavior.
- `23-27-32`, `23-30-41`, `23-34-14` and `23-36-29` are intermediate isolated/partially verified runs. They predate the accepted final matrix status semantics or latest four-round matrix.

- `physics-matrix-rotated-2026-12-14T00-32-31.290Z.json` is a second four-round order-rotated confirmation run with the same 12 measured samples/fixture/engine. It remains diagnostic and is not substituted for the accepted report above.

Do not use diagnostic reports for engine selection. Keep them only as development history.
