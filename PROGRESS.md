# PROGRESS (rewrite each session; newest state only; under 60 lines)

## Current goal
v0.1 spec approved; next is Milestone 1 (sync engine and server confirmation).

## Done (verified)
- Spec, architecture and ADRs 0001-0002 approved by the owner 2026-12-08 (`docs/spec.md`, `docs/architecture.md`).
- 35 acceptance tests written and pending (strict expected failures): 14 sync engine, 11 server over HTTP, 10 solver and generation.
- The 14 engine tests passed against a throwaway prototype at authoring time, and six broken variants each failed at least one (prototype not committed).
- Minimal Node scaffold: root `package.json` (workspaces, `node --test`), empty `package-lock.json`.

## In progress
Spec PR on branch `human/v01-spec` (protected-change label), awaiting review and merge by the owner.

## Next (max 5, ordered)
1. Break Milestone 1 into tickets (`to-tickets`): core domain, ledger, replica and sync, server and auth, CI PostgreSQL service.
2. First M1 ticket adds ESLint, Prettier and typecheck (dependency approval in the issue).
3. Owner activates M1 acceptance tests when the sync engine and server land (protected change).
4. Milestone 2: solver, `pyproject.toml`, OR-Tools pin, generate and publish.
5. Milestone 3 detail and its acceptance tests (web build and Android emulator).

## Decisions made
- Acceptance tests use `node:test` with `expectFailure` (ADR 0001); `ACCEPTANCE_RUN_PENDING=1` runs them for real.
- Sync model: server-sequenced ledger, last-writer-wins registers on hybrid logical clocks, server-confirmed exclusive actions (ADR 0002).

## Gotchas / do not
- Node 26 or later is required (`expectFailure`).
- Server acceptance tests reset `TEST_DATABASE_URL`; never point it at the development database.
- Activating server tests needs a PostgreSQL 16 service container in CI (protected change).
- Keep acceptance files under 400 lines and lines within 100 characters (future Prettier).

## How to verify
`./verify --fast`; pending tests for real: `ACCEPTANCE_RUN_PENDING=1 npm test`.

## Open questions for human
See the Open questions in `docs/spec.md` (availability on claims, partial coverage, swap approval, fairness weights, hosting and emulator route, staff dropping shifts).
