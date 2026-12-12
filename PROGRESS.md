# PROGRESS (rewrite each session; newest state only)

## Current goal
Release readiness on `work/release-readiness`: offline swaps with conflicting approvals resolve to one authoritative winner with durable recovery, on Web and React Native.

## Delivered this round
1. Durable journal: each ledger transaction is one fsynced NDJSON line (`{"tx":[...]}`). A torn last line is dropped whole and truncated on restart; a corrupt earlier line refuses to start; a failed write truncates back and rolls the store and the ledger cache back. Legacy one-event lines still load.
2. Server store: `server/src/sqliteLedgerStore.js` (node:sqlite, WAL, synchronous FULL, `BEGIN IMMEDIATE`/`ROLLBACK`). `DATA_FILE=*.sqlite` selects it; other paths use the journal.
3. Mobile swap flows: `openCompanion` gains `proposeSwap`, `acceptSwap`, `declineSwap`, `shifts()` and a `swaps` view (pending, open, accepted, declined, withdrawn, rejected with server reason), persisted in the SQLite replica.
4. React Native app in `app/` (Expo SDK 58, RN 0.88.2, expo-sqlite), isolated package and lockfile because the root lockfile is protected: sign-in, offline session reopen, My shifts, offer swap, accept/decline, waiting and refused lists, sync status with offline count, 44 pt targets and accessibility roles.

5. PostgreSQL ledger store in `server/postgres/` (isolated package, `pg` 8.23.1, own lockfile). Each transaction takes `pg_advisory_xact_lock`, so several server instances share one authoritative order. `LEDGER_STORE=postgres` with `DATABASE_URL` selects it. The ledger now awaits store calls, so memory, SQLite and PostgreSQL share one contract.
6. Mobile tokens live in Expo SecureStore; the SQLite session row holds no token and legacy rows are migrated. Tokens within 60 s of expiry, missing tokens and 401 responses never retry the network: the app asks for sign-in as the same person and keeps local changes.
7. Rendered screen tests (jest-expo, Testing Library RN 14) for Schedule and SignIn states.

## Verification (measured 2026-12-12, Windows, CPU)
- PostgreSQL 18 tests on a temporary loopback-only cluster (initdb, trust auth, 127.0.0.1, free port, per-test database, removed after): persistence across store instances, idempotent replay and mismatch, device binding, gap and throw rollback, 8 concurrent claims through 4 instances confirm exactly 1 with log seqs [1, 2]. Removing the advisory lock makes the concurrency test fail (duplicate `rota_log_pkey`).
- Server process on PostgreSQL: seeded 42 shifts, killed, restarted without reseed; 77 log rows.
- `cd app && npx jest --maxWorkers=1`: 5 screen tests pass (not part of `./verify`). App node tests: 10 pass.
- Android Hermes bundle rebuilt with SecureStore (1.7 MB).
- `node --test` on sync, server and app tests: all pass (sync+server 49, app 5). New tests failed before each fix.
- Kill test: a child process SIGKILLed right after `commit` keeps the commit on restart.
- Server process smoke: `DATA_FILE=r.sqlite SEED_DEMO=1` seeded 42 shifts; killed by timeout and restarted without reseeding.
- `npx expo export --platform android` and `--platform ios`: Hermes bundles built (1.7 MB each). Bundling only, not a native build or device run.
- `./verify --fast`: PASS. format, lint and typecheck steps skip (no scripts defined).

## Gaps and blockers
- No native build, emulator or device run yet; no native offline claim. Needs Android SDK or an online build route.
- No emulator or Android SDK installed; screen tests run in jest-expo, not on a device. No native offline claim.
- `./verify` does not run the jest screen tests or install `server/postgres`; PostgreSQL tests skip when no binaries are found (`PG_BIN`).
- No token refresh endpoint; expired sessions need a password sign-in.
- OR-Tools solver unbuilt.

## Next gate
Android emulator run of `app/` against a PostgreSQL-backed server with an airplane-mode swap scenario (needs an Android SDK route), then the OR-Tools solver.
