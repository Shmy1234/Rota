# PROGRESS (rewrite each session; newest state only)

## Current goal
v4 on `agent/v4-polish`: the two-phone replay as the signature scene, a reproducible accessibility check, current README results, video notes, and the mobile decision with a tested companion claim core.

## What works (measured 2026-12-11, Node 26.13.1, Windows 11)
- `npm test`: 161 of 161 passing (14 activated engine acceptance tests, 125 unit/server/web tests, 1 companion test, 21 expected-failure acceptance tests for the unbuilt PostgreSQL store and solver).
- `npm run build`: clean (`index-*.css` 20.13 kB / 5.24 kB gzip, `index-*.js` 293.90 kB / 90.79 kB gzip).
- `scripts/check-demo.cjs`: both reconnection orders pass against the running server (first phone confirmed, the other `capacity_full`).
- `scripts/check-a11y.cjs`: 0 of 28 checks with axe WCAG 2.x A/AA violations or horizontal overflow (7 views, 1440 and 375 px, dark and light).
- `python scripts/guard.py docs | hygiene | diff --base origin/main | commits --base origin/main`: all ok.
- Demo replay (`#/demo`): Play, Pause, Step, Reset and reconnect order over real HTTP; pauses when hidden or off screen; static frames under reduced motion. Choreography in `docs/design/motion.md`.
- Mobile: decision and layouts in `.plans/rota-mobile-design-spec.md`; `app/src` has the claim workflow and SQLite replica store, tested with `node:sqlite`.

## Not done
- Expo screens, Android emulator CI job and secure token storage (Milestone 3).
- Forced colors, 200% zoom, 320 px width, screen reader and slow-network runs (see `docs/design/qa.md`).
- `./verify --fast` was not run as a whole on Windows; its steps (`npm test`, build, guard) were run directly. CI runs it on Linux.
- PostgreSQL store and OR-Tools solver (21 expected-failure acceptance tests).

## Next
1. PostgreSQL ledger store and `server/src/cli.js reset`.
2. OR-Tools solver and generate/publish flow.
3. Expo screens on top of `app/src/companion.js`, then the emulator job.

## How to verify
`npm test`; `npm run build`; guard commands above; with `npm run demo` running: `node scripts/check-demo.cjs` and `node scripts/check-a11y.cjs` (`ROTA_PLAYWRIGHT`, `ROTA_AXE`, `ROTA_WEB_URL` as needed).
