# PROGRESS (rewrite each session; newest state only)

## Current goal
v3 web UI redesign on `agent/v3-design` (branched from `origin/main`): editorial ledger direction across dark charcoal and warm paper light themes, semantic token architecture, promoted workspace sync bar, mobile day-card and day-jump layout, reduced-motion-safe transitions, Playwright + axe-core WCAG 2.2 AA verification, and refreshed README screenshots.

## What works (measured 2026-12-11, Node 26.13.1, Windows 11)
- `npm test`: **160 of 160 passing, 0 failures** (47.9 s total; includes all 14 activated engine acceptance tests passing for real, 125 unit/server/web tests, and 21 expected-failure acceptance tests for the unbuilt PostgreSQL store and solver).
- `npm run build` (`tsc --noEmit && vite build`): **passes cleanly** (0 TypeScript errors; `dist/assets/index-*.css` 19.10 kB / 4.96 kB gzip, `dist/assets/index-*.js` 291.29 kB / 89.89 kB gzip).
- Real Chrome verification (Playwright + axe-core against seeded server + Vite preview):
  - **0 axe-core WCAG 2.2 AA violations** and **0 px horizontal overflow** across 34 checks covering Login, Schedule (manager online, manager offline pending, staff), My shifts, Swaps, Availability, NewShift modal, and `#/demo` (initial and post-reconnect conflict) at both 1440 px and 375 px in both dark and light themes.
  - Verified keyboard flows: skip link focuses `#main-content`, arrow keys traverse schedule shift cells, `[` and `]` step weeks, `+ New shift` opens a focus-trapped dialog closed by Escape with focus restored, and `prefers-reduced-motion: reduce` disables animations (`animationName === "none"`).
- `python scripts/guard.py docs | hygiene | diff --base origin/main | commits --base origin/main`: **all ok** (zero code comments, zero protected-path changes, zero AI attribution, zero invisible Unicode).
- Web UI redesign (`web/`):
  - Semantic tokens in `web/src/tokens.css` (sRGB hex defaults + OKLCH brand overrides) for warm paper light (`#f6f4ef`, emerald `#176a4c`) and warm charcoal dark (`#20221e`, sage `#a9d4b7`), split into `styles.css`, `schedule.css`, and `demo.css`.
  - Promoted workspace `SyncBadge` strip with explicit demo offline toggle (`Simulate offline` / `Go online`), hollow offline indicator, amber pending count, and aligned `Activity` rail with `#clientSeq` pending items and rejection explanations.
  - Hairline 7-column desktop ledger grid with tabular coverage summary bar, role edge stripe and swatch badges, mobile 7-day jump bar and single-column bordered day cards with 44 px touch targets, equal-height two-phone conflict demo with bottom-anchored server verdicts, and reduced-motion-safe state transitions.
  - Design spec and treatment comparison (`paper-roster`, `night-ledger`, `role-blocks`) recorded in `.plans/rota-design-spec.md`.
  - Fresh 2x screenshots replaced in `docs/images/` (`schedule-desktop-dark.png`, `schedule-desktop-light.png`, `schedule-mobile-dark.png`, `demo-conflict-dark.png`).

## Unavailable checks / not done
- `./verify --fast` bash runner was not run directly on Windows PowerShell; its constituent local checks (`npm test`, `npm run build`, and all four `python scripts/guard.py` commands) were run directly and passed. GitHub CI runs the Linux workflow as the final gate.
- 21 acceptance tests remain expected failures because PostgreSQL (`TEST_DATABASE_URL`, `server/src/cli.js reset`) and the Python OR-Tools solver (Milestone 2) are not implemented yet.
- Not run: PostgreSQL integration tests, OR-Tools solver tests, real-device mobile / Expo app (Milestone 3).

## Decisions
- Selected the unified warm-paper light / warm-charcoal dark ledger direction over full-card role tinting so neutral shift surfaces keep pending amber, offline rust, confirmed green, and rejected red unambiguous.
- Preserved all existing APIs, replica behavior, routes, fixture accounts, acceptance-test marks, and protected paths.

## Next
1. PostgreSQL ledger store and `server/src/cli.js reset`, then activate the 11 server acceptance tests.
2. Python OR-Tools solver and generate/publish flow (Milestone 2), then activate the 10 solver/publish acceptance tests.
3. Root ESLint/Prettier/typecheck scripts and automated axe check in CI.
4. Expo app (Milestone 3).

## How to verify
`npm test`; `npm run build`; `python scripts/guard.py docs`; `python scripts/guard.py hygiene`; `python scripts/guard.py diff --base origin/main`; `python scripts/guard.py commits --base origin/main`.
