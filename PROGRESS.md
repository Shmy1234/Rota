# PROGRESS (rewrite each session; newest state only)

## Current goal
Release readiness on `work/release-readiness`: offline swaps with conflicting approvals resolve to one authoritative winner with durable recovery, on Web and React Native.

## Delivered this round
1. Durable journal: each ledger transaction is one fsynced NDJSON line (`{"tx":[...]}`). A torn last line is dropped whole and truncated on restart; a corrupt earlier line refuses to start; a failed write truncates back and rolls the store and the ledger cache back. Legacy one-event lines still load.
2. Server store: `server/src/sqliteLedgerStore.js` (node:sqlite, WAL, synchronous FULL, `BEGIN IMMEDIATE`/`ROLLBACK`). `DATA_FILE=*.sqlite` selects it; other paths use the journal.
3. Mobile swap flows: `openCompanion` gains `proposeSwap`, `acceptSwap`, `declineSwap`, `shifts()` and a `swaps` view (pending, open, accepted, declined, withdrawn, rejected with server reason), persisted in the SQLite replica.
4. React Native app in `app/` (Expo SDK 58, RN 0.88.2, expo-sqlite), isolated package and lockfile because the root lockfile is protected: sign-in, offline session reopen, My shifts, offer swap, accept/decline, waiting and refused lists, sync status with offline count, 44 pt targets and accessibility roles.

## Verification (measured 2026-12-12, Windows, CPU)
- `node --test` on sync, server and app tests: all pass (sync+server 49, app 5). New tests failed before each fix.
- Kill test: a child process SIGKILLed right after `commit` keeps the commit on restart.
- Server process smoke: `DATA_FILE=r.sqlite SEED_DEMO=1` seeded 42 shifts; killed by timeout and restarted without reseeding.
- `npx expo export --platform android` and `--platform ios`: Hermes bundles built (1.7 MB each). Bundling only, not a native build or device run.
- `./verify --fast`: PASS. format, lint and typecheck steps skip (no scripts defined).

## Gaps and blockers
- No native build, emulator or device run yet; no native offline claim. Needs Android SDK or an online build route.
- RN screens have no component tests (no RN test renderer installed); logic is covered through `companion` and `session` tests.
- Session token is stored in expo-sqlite, not secure storage; expiry is not refreshed.
- PostgreSQL store not built; SQLite is the durable server store for now. No PostgreSQL available locally.
- OR-Tools solver unbuilt.

## Next gate
Android emulator run of `app/` against a local server with an airplane-mode swap scenario, then a PostgreSQL ledger store behind the same transaction contract.
