# Physics benchmark result archive

`physics-matrix-rotated-2026-12-14T06-07-40.774Z.json` is the accepted COX-2.2/2.3 matrix. It compares the current TypeScript solver, Rapier 2D deterministic WASM, Box2D 3.1 through wrapper 4.2.0, Box2D 3.3 through current wrapper 7.0.1, and Rapier 3D deterministic WASM. Five isolated candidate-process rounds rotate order; each candidate/fixture has one warmup plus three measured runs per round (15 measured runs). It records per-process checkpoint repeatability and whether native snapshot restore was truly exercised.

`diagnostic/` retains intermediate and superseded reports for auditability. They are not acceptance matrices:

- Earlier Box2D 3.2 / wrapper 6.0.0 matrix and smoke output are diagnostic only. Upstream explicitly warns that v6.0.0 carries a performance/size regression. The selected current candidate is Box2D 3.3.0 / wrapper 7.0.1.
- The original four-candidate matrix predates the Box2D 3.3 candidate and is superseded by the five-candidate report above.
- Other reports include a 2026-12-13 Box2D 3.2 run, one-repetition joint smoke tests, combined-process measurements and intermediate order rotations. See the JSON metadata and source pins before reusing any values.

Do not treat snapshot byte counts from different engines as interchangeable formats. Box2D 3.3 and Rapier 2D both pass native restore/hash checks; Box2D 3.1 wrapper 4.2.0 does not expose the core snapshot APIs and reports JSON body-state checkpoints only.
