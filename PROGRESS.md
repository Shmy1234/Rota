# PROGRESS (rewrite each session; newest state only)

## Current goal
v1 finish and polish on `agent/v1-finish` (stacked on `agent/9-sync-ledger`): replica, server, web app, demo, README.

## What works (measured 2026-12-10, Node 26.13.1, Windows 11)
- `@rota/sync` replica (`createReplica`, `memoryReplicaStore`, `httpTransport`): all 14 engine acceptance tests pass with `ACCEPTANCE_RUN_PENDING=1` (simulated, in-memory).
- Fastify server (`server/`): login (Argon2id via `node:crypto`, HS256 12 h tokens, throttle after 10 failures), push, pull with paging, state, org, health, limits (500 ops, 1 MiB), device binding, allow-listed CORS origin. Journal file persistence via `DATA_FILE`. Tested in `server/test/` (login, auth, throttle, limits, two-client claim race over the HTTP routes with Fastify inject).
- Web app (`web/`): schedule grid with coverage summary, claim, my shifts, swaps (offer, accept, decline, withdraw), availability editor, manager create/assign/unassign/cancel, sync badge with offline toggle, activity panel with rejected reasons, two-phone conflict demo at `#/demo`. `tsc --noEmit` and `vite build` pass. Clicked through in the in-app browser: login, claim, reload with a pending op, full conflict demo (Cal confirmed, Dee `capacity_full`).
- `npm run demo` starts a seeded server and Vite and opens the browser.
- 96 unit and server tests pass (`node --test packages server`).

## Known failing / not done
- `./verify --fast` and plain `npm test` FAIL: the 14 engine acceptance tests now pass but are still strict expected failures (`pendingUntil` in protected `acceptance/`). The owner must remove the marker in a protected-change commit. Nothing else fails.
- 20 other acceptance tests need PostgreSQL (`TEST_DATABASE_URL`, `server/src/cli.js reset`) or the OR-Tools solver; neither exists. No PostgreSQL store, no migrations, no solver (Milestone 2), no Expo app (Milestone 3).
- Not run: `./verify --full`, axe accessibility audit, light theme visual check, mobile layout check, real-device offline.
- No ESLint, Prettier or typecheck scripts in the root package.json (Milestone tooling ticket #12).

## Decisions
- Replica stores its whole state (log, pulled entries, cursor, hybrid clock) through `load/save`; organization is passed in or learned from the store. Local view applies unpulled non-exclusive edits only when the organization is known.
- Server uses `memoryLedgerStore(journal)` replaying an append-only file instead of PostgreSQL for now.
- Web app is `web/` (React, Vite, TypeScript) rather than Expo; the spec's `app/` stays reserved for Expo.
- The browser resets its local replica if the server head is behind its cursor (ephemeral demo server restart).

## Next
1. Owner: activate the 14 engine acceptance tests (protected change), review the dependency additions in `package.json` and the lockfile.
2. PostgreSQL ledger store and `server/src/cli.js reset`, run the server acceptance tests in CI.
3. Solver and generate/publish (Milestone 2).
4. ESLint, Prettier, typecheck scripts; axe check of the web app.

## How to verify
`npm run demo`; `node --test packages server`; `ACCEPTANCE_RUN_PENDING=1 node --test --test-concurrency=1 acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js`; `npm run build`.
