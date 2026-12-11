# PROGRESS (rewrite each session; newest state only)

## Current goal
v2 polish pass on `agent/v2-polish` (branched from `origin/main`): web accessibility/theme/responsive/keyboard polish, expanded unit/integration test coverage, headless Chrome rendered screenshots, and refreshed README/PROGRESS metrics.

## What works (measured 2026-12-11, Node 26.13.1, Windows 11)
- `npm test`: **160 of 160 passing, 0 failures** (20.8 s total; includes all 14 activated engine acceptance tests passing for real, 125 unit/server/web tests, and 21 expected-failure acceptance tests for the unbuilt PostgreSQL store and solver).
- `node --test packages server web`: **125 of 125 passing** (5.2 s) across `@rota/core` (HLC ordering, non-exclusive registers, availability windows, swaps, assignments, publish), `@rota/sync` (ledger, journal replay, offline claim/swap races, replica restart/dropped-response recovery, HTTP non-JSON error handling), `server/` (auth, token expiry/tampering, 15-minute throttle expiry and isolation, HTTP limits/CORS/error codes, `fileJournal` restart replay, demo seeding), and `web/test/` (formatting, schedule grid keyboard navigation, shift filtering, availability window validation).
- `node --test --test-concurrency=1 acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js`: **14 of 14 passing** (11.8 s; 200-history convergence test measured at 4.1 s, simulated in-memory ledger).
- `npm run build` (`tsc --noEmit && vite build`): **passes cleanly** (0 TypeScript errors, Vite production bundle built).
- `python scripts/guard.py docs | hygiene | diff --base origin/main | commits --base origin/main`: **all ok** (zero code comments, zero protected-path changes, zero AI attribution, zero invisible Unicode).
- Web app (`web/`):
  - Dark & light themes refined for WCAG AA contrast (including danger buttons, focus outlines, and light-theme semantic colors), automatic `prefers-color-scheme` fallback, skip link, and semantic landmarks.
  - Zero horizontal overflow verified in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`) against the seeded demo server + Vite preview: 1280 px desktop dark/light (`scrollWidth: 1265 <= 1280`, `gridOverflow: false`) and 375 px mobile on both schedule and `#/demo` (`scrollWidth: 375 <= 375`).
  - Schedule grid keyboard navigation (Arrow keys, Home/End, `[`/`]` week shortcuts), role & open-only filters, accessible `NewShift` modal dialog with focus trap and Escape handling, `ShiftCard` cancel confirmation Escape/Keep controls, `MyShifts` weekly hours progressbar + shift preference toggles + Escape-closable `SwapForm`, `Swaps` All/Open/Closed filters, `Availability` manager default bugfix + up to 4 non-overlapping windows with live validation, `SyncBadge` live region refinement + manual Sync button, `Activity` full rejection history toggle, and `#/demo` stepper/cleanup polish.
  - Real rendered screenshots captured into `docs/images/` (`schedule-desktop-dark.png`, `schedule-desktop-light.png`, `schedule-mobile-dark.png`, `demo-conflict-dark.png`) and linked in `README.md` (all placeholders replaced).

## Unavailable checks / not done
- `./verify --fast` shell runner (bash script + PostgreSQL/CI environment) was not executed directly as a single shell script; its constituent local checks (`npm test`, `npm run build`, and all four `python scripts/guard.py` commands) were run directly and passed.
- 21 acceptance tests remain expected failures because PostgreSQL (`TEST_DATABASE_URL`, `server/src/cli.js reset`) and the Python OR-Tools solver (Milestone 2) are not implemented yet.
- Not run: PostgreSQL integration tests, OR-Tools solver tests, automated axe-core CLI audit, real-device mobile / Expo app (Milestone 3).
- No ESLint, Prettier, or root typecheck script in protected `package.json` (Milestone tooling ticket #12).

## Decisions
- Extracted pure web helpers (`web/src/scheduleNav.ts`, `web/src/availabilityLogic.ts`) with type-only relative imports so Node 26 runs `web/test/*.test.ts` natively under `npm test` without adding dependencies or touching `package.json`.
- Fixed `packages/sync/src/httpTransport.js` so non-JSON HTTP error responses (such as 502/503 proxy pages) raise `HttpError` instead of `SyntaxError`.
- Fixed `Availability` manager default selection so managers edit the first staff member shown in the dropdown rather than their own manager id, and fixed `Demo` reset cleanup to close all three device timers.

## Next
1. PostgreSQL ledger store and `server/src/cli.js reset`, then activate the 11 server acceptance tests.
2. Python OR-Tools solver and generate/publish flow (Milestone 2), then activate the 10 solver/publish acceptance tests.
3. Root ESLint/Prettier/typecheck scripts and automated axe accessibility check in CI.
4. Expo app (Milestone 3).

## How to verify
`npm test`; `npm run build`; `node --test packages server web`; `python scripts/guard.py docs`; `python scripts/guard.py hygiene`; `python scripts/guard.py diff --base origin/main`; `python scripts/guard.py commits --base origin/main`.
