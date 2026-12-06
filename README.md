# Inertia Dial

A rotating-table inertial puck simulator. A local directional impulse is rotated
by the dial angle at the **start of each beat** into world coordinates; the puck
then moves by its updated world velocity. Drift (`wait`) still advances the
rotating frame. Steps that would leave radius `4` are refused and never enter the
journal. The target is the dial-coordinate latch `(1, −2)`.

## Run the app

```bash
python3 -m http.server 8123 --directory /workspace
# open http://127.0.0.1:8123/index.html
```

- `index.html` — ordinary page: Glide/Slip cards, real dpad controls, canvas,
  CSV/JSON export & reopen, the **work-order & handoff** panel, and the three
  local catcher seats with the X-first reading-order export.
- `handoff.html?route=fastest|frugal` — 390px continuation page that loads the
  checkpoint original saved after the first appended push and continues with the
  real controls, then signs the work order.
- `catcher.html` — 390px X→Y catcher reading handoff: loads the X-first order,
  performs the real Y read, applies the `|X|,|Y| ≤ 1.25` acceptance rule, and
  signs only when both axes pass; a hooded Y stays pending.

## Tests

```bash
npm test            # node --test: 57 tests (30 baseline + plan/reading/pages)
```

Key pure modules (no DOM): `src/dial.mjs` (physics), `src/journal.mjs`
(replay/journal), `src/archive.mjs` (marked, replay-verified records),
`src/orders.mjs` (availability/latch), `src/catcher.mjs` (seat relative
velocity `u − ω(−q_y, q_x)`), `src/plan.mjs` (exhaustive first-arrival solver,
Pareto front, tier diagnosis), `src/handoff-record.mjs` (continuation
verification + work-order receipts), `src/reading.mjs` (reading-order protocol
and tamper rejection).

## Planning result (common opening = Glide's real first empty beat)

Normal caps `追加 ≤ 5 拍 / 非空推 ≤ 5`: 8 feasible first-arrival methods; the
non-dominated pair is `(3 拍, 3 推) = north,north,south` (fastest) and
`(4 拍, 2 推) = north,wait,wait,north` (fewest pushes). Tight caps
`3 拍 / 2 推` have **no legal solution**: the only ≤3-beat route needs 3
pushes, and the 2-push route needs 4 beats; the UI disables issuing a
continuation order and sign-off, while the normal tier stays available.

## Evidence run

```bash
python3 -I tools/evidence_run.py        # drives bundled Chromium via Playwright
node tools/plan_dump.mjs evidence       # solver/catcher authoritative JSON
node tools/integrity_check.mjs evidence
```

The committed-style run artifacts, 64 browser assertions, screenshots, exports,
receipts, fraud cases and the Chinese walkthrough are under `evidence/`
(start with `evidence/REPORT.md`).
