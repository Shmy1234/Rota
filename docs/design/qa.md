# QA notes (v4)

Environment: Windows 11, Node 26.13.1, Chrome via Playwright, seeded dev server (`server/src/main.js` with `SEED_DEMO=1`) and Vite dev server.

| Severity | Finding | Fix | Retest |
|---|---|---|---|
| High | The replay's phone component was left half-edited (undefined `scene`, duplicate `name`), so the demo route did not compile. | Removed the stray lines; the phone renders from props. | `tsc --noEmit` clean; `scripts/check-demo.cjs` passes both reconnection orders. |
| High | Each Reset created the demo shift two weeks after the latest shift, so after about ten runs the scene sat months ahead (seen: 24 May on 11 Dec). | Reset cancels earlier demo shifts through the manager replica and uses the first week, two weeks out, where neither Cal nor Dee holds a shift. | Repeated resets stay on Mon 21 Dec; both orders still pass. |
| Medium | axe `label-content-name-mismatch` (WCAG 2.5.3) on the demo-account buttons, the Cancel shift button and the mobile day-jump buttons: the accessible name did not contain the visible label, which breaks voice control. The earlier "0 violations across 34 checks" claim had no script in the repo and did not catch it. | Accessible names now start with or contain the visible text. Added `scripts/check-a11y.cjs`. | 0 of 28 checks with violations or overflow. |
| Medium | README test counts and timing were stale after the companion test was added. | Re-ran every command in the Results table and updated values and run conditions. | See README. |

Not covered in this pass: forced colors, 200% zoom and 320 px width, screen reader runs (only automated role and name checks), slow-network profiling, real devices.
