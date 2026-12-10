# PROGRESS

## Current goal
Finish and polish on the existing `agent/v1-finish` branch. Stopped at the mandatory red-baseline rule before implementation.

## Baseline measured 2026-12-10
- `./verify --fast` cannot launch directly from PowerShell (access denied); ran it with `C:\Program Files\Git\bin\bash.exe` instead.
- Fast verification: FAIL. Node v26.13.1 test runner reported 126 tests, 112 pass, 14 fail, 0 skipped.
- All 14 failures are strict expected failures that now pass: 5 in `acceptance/sync-engine.test.js`, 9 in `acceptance/sync-scenarios.test.js`. Protected acceptance files were not changed.
- Docs and hygiene could not run: Python is unavailable. No environment setup attempted.
- Format, lint and types were skipped by verify because root package scripts are absent.
- Evidence: `artifacts/verify/20261210T234412Z/` (ignored generated output).
- No full verification, web build, browser checks, PostgreSQL or solver validation performed.

## Existing work preserved
- Current HEAD: `b21c6e4` (server and web workspace dependencies). Recent commits include replica/HTTP transport and ledger journal support.
- Uncommitted at start: `server/src/`, `server/fixtures/`, `server/test/`. Left unchanged.
- Existing seed test passed in the baseline; server HTTP/auth behavior remains unverified in this run.
- Earlier stacked PRs #18 to #22 cover core values, fold, assignments, swaps and sync ledger; merge order and inherited lockfile guard issue still need owner review.

## Changes this run
- Created `COMMIT_PLAN.txt`, listing inherited changes first in logical groups, followed by this handoff.
- Rewrote this progress file with measured baseline results and remaining work.
- No application changes, commits, pushes, branch changes, or writes to `.git` or `.factory`.

## Next
1. Owner: review and activate the passing Milestone 1 engine acceptance tests in a separate authorized protected change. Do not weaken them.
2. Rerun the pending engine tests for real with `ACCEPTANCE_RUN_PENDING=1` in an environment with Python; do not infer server or solver readiness from expected failures.
3. Once baseline verification is green, resume finish work: complete the web UI and `scripts/demo.js` (the existing `npm run demo` target is missing).
4. Verify server authentication, HTTP confirmation and persistence; PostgreSQL acceptance remains outstanding.
5. Rewrite the stale planning README, add reproducible evidence, and document remaining OR-Tools, Expo and native-device gaps.

## Constraints and decisions
- `.git` and `.factory` are read-only. Logical commits are recorded in root `COMMIT_PLAN.txt`; no push scripts.
- Acceptance tests, CI, lockfiles and guard files remain protected. No new dependencies added.
- Core is event-sourced; exclusive actions require ledger confirmation. Stores and transport are injected.
- Prior decisions awaiting review: swap rejection order, publish behavior for already-confirmed items, and manager swap withdrawal permissions.
