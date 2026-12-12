# Rota local release readiness

Verified on work/release-readiness with Node 26.13.1, Python 3.11, OR-Tools 9.14.6206 and isolated PostgreSQL 18.7 on Windows.

- Git Bash ./verify --fast passed. Evidence in artifacts/verify/20261212T161544Z. All 190 Node tests passed, zero skipped. Jest Expo passed 5 screen tests in one suite. Root format, lint and typecheck scripts are absent. The web build runs tsc --noEmit.
- The 11 HTTP and 10 schedule-generation acceptance cases ran with expected failures disabled. The 25-person case took 1.56 seconds in this run. Both CP-SAT and the dependency-free fallback covered the seeded week under independent checks.
- Tested competing offline swap accept and withdrawal, SQLite replica reopening, PostgreSQL replay and HTTP restart. Refresh tests cover parallel reuse, access expiry, absolute expiry, logout and secure mobile storage.
- npm run build passed. Offline Expo exports with --max-workers 1 produced Android and iOS Hermes bundles. No native device or airplane-mode run was available.
- Local ZIP under artifacts/release includes source, web build and mobile exports. Install dependencies per README.md. No dependency caches, private environment or databases included.
- Only protected edit is .github/workflows/verify.yml. Hosted CI and its protected-change approval remain outside local verification. No guard or acceptance edits. No push or deployment.
- Logout revokes renewal, and existing access tokens live until expiry. The fallback targets feasibility only. The demo uses synthetic availability and 35-hour weekly caps.

## Durable refresh sessions

PostgreSQL and SQLite now rotate the SHA-256 digest with one conditional UPDATE. File journals use a sibling .sessions.sqlite database. Memory-only runs remain ephemeral.

- All 17 focused Node tests passed with one worker and no skips (artifacts/session-pass.log). Two independent stores competed for one token. Tests covered reopening, logout, absolute expiry and native renewal with simulated storage.
- HTTP smoke checks passed through three clean server processes each for SQLite and file journals. Login survived restart, rotation succeeded and both consumed and signed-out tokens were rejected after another restart.
- This pass reused unchanged web and Expo builds for the local archive. No full suite rerun or device test.

## 2026-12-12 - Targeted design fixes

Compacted the web schedule and combined coverage figures. Claim uses the existing placement rules. Unmarked availability stays advisory with one weekly notice. Refreshed desktop and mobile schedule captures.
