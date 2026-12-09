# PROGRESS (rewrite each session; newest state only; under 60 lines)

## Current goal
Milestone 1 (sync engine and server confirmation): tickets #5 to #17, worked in order.

## Done (verified)
- Tickets created: #5 core values and clock, #6 non-exclusive fold, #7 claim/assign/cancel checks, #8 swaps and publish, #9 ledger, #10 replica, #11 engine acceptance readiness, #12 tooling, #13 server skeleton, #14 PostgreSQL, #15 auth, #16 endpoints and httpTransport, #17 server acceptance readiness.
- #5 code written on branch `agent/5-core-values` (`packages/core`: ids, organization, 12 operation types, hybrid logical clock, stamp order); 24 unit tests pass with `node --test packages/core/test`. Not yet pushed.

## In progress
#5 is blocked: a new workspace package makes `npm ci` fail until `package-lock.json` lists it, and the lockfile is a protected path. `./verify --fast` is red on node-install with the lockfile unchanged. Waiting for the owner to allow a one-time lockfile update (`npm install --package-lock-only`, adds 8 lines) under the protected-change label, or to commit it.

## Next (max 5, ordered)
1. Unblock the lockfile for #5, then open its PR (script pattern `.factory/scripts/open-standards-prs.ps1`).
2. #6, #7, #8 stack on the previous branch (pure core, no dependencies).
3. #9, #10 (@rota/sync), then #11 reports the 14 engine acceptance tests ready for activation.
4. #12 and #13 to #17 need owner approval of dependencies (see each issue) and a PostgreSQL 16 CI service (protected workflow change).

## Decisions made
- Argon2id and HS256 use `node:crypto` (no dependency). Plain JavaScript with runtime parsing at boundaries.
- Operation payloads are parsed strictly: unknown or missing fields are refused. The "same local date" shift rule and availability-inside-date rule need the time zone and are checked at the fold (#6).
- Spec has 12 operation types (4 non-exclusive, 8 exclusive); the issues say 13 in two places.

## Gotchas / do not
- Node 26 or later is required. Never set `GUARD_ALLOW_PROTECTED` yourself.
- Every ticket that adds a workspace (`packages/sync`, `server`) hits the same lockfile issue.
- Server acceptance tests reset `TEST_DATABASE_URL`; no local PostgreSQL is installed.

## How to verify
`./verify --fast`; pending tests for real: `ACCEPTANCE_RUN_PENDING=1 npm test`.

## Open questions for human
Lockfile updates for new workspaces (above); dependency approvals in #12 to #16; spec open questions in `docs/spec.md`.
