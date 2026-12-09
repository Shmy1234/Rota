<!-- factory-template: v1 -->
# Rota

Constraint-preserving offline workforce management. Status: planning. Context: `docs/context.md`. Spec: `docs/spec.md` (approved 2026-12-08). Architecture: `docs/architecture.md`. Decisions: `docs/adr/`.

## Start of every session
1. Read `PROGRESS.md` and run `git log -10 --oneline`.
2. Run `./verify --fast`. If it is red before you change anything, stop and report.
3. Work only on the GitHub issue you were given (`gh issue view <N>`). One issue per session.

## Commands
- `./verify --fast`: format, lint, types, tests, docs check (run before every commit)
- `./verify --full`: everything in fast + guard against `main` + artifacts in `artifacts/verify/` (run before a PR)
- `ACCEPTANCE_RUN_PENDING=1 npm test`: run pending acceptance tests for real (they are strict expected failures until activated)
- Environment: open in a Codespace or devcontainer (`.devcontainer/devcontainer.json` installs the toolchain). Variables: `.env.example`, explained in `docs/environment.md`.
- Language steps switch on when their manifest exists (pyproject.toml, package.json, Cargo.toml,
  go.mod, CMakeLists.txt). Until then only the docs check and the guard run.

## Layout
- `docs/adr/`: decisions. `scripts/`: guard and protected paths (protected).
- `packages/core/`: pure domain. `packages/sync/`: `@rota/sync`, the sync engine and acceptance seam.
- `server/`: Fastify HTTP API and PostgreSQL. `solver/`: Python OR-Tools (Milestone 2). `app/`: Expo (Milestone 3).
- `acceptance/`: human-owned acceptance tests, support code and fixtures (protected).

## Boundaries
- Implement only what the current milestone's issue allows; milestones are listed in `docs/spec.md`.
- Dependencies point one way: `app -> sync -> core` and `server -> sync -> core`.
- `core` imports no I/O, framework, clock or randomness; `sync` imports no Fastify, PostgreSQL, SQLite or React Native.
- `server` reaches `solver` only as a child process with JSON in and out.

## Rules
- Follow `docs/engineering/index.md`: SOLID, one-way dependencies, size limits, language standards.
- No comments or docstrings in code. Names, types and small functions carry intent; rationale goes in `docs/` and ADRs.
- No AI attribution and no invisible Unicode in files, commits or PR text (`./verify` checks both).
- Configuration only through the environment variables in `.env.example`; never commit secrets or `.env`.
- Write the failing test first (`tdd` skill). Smallest diff that passes. Refactors are separate tickets.
- Never edit paths listed in `scripts/protected-paths.txt` (acceptance tests, CI, tool configs, lockfiles, this file). If one looks wrong, stop and say why.
- Touch only the files the issue allows. No new dependency without approval in the issue.
- Never claim a result you did not measure. Label results as simulated, estimated or measured.
- Inject time, randomness and I/O; no ambient `now()` or unseeded randomness in core logic.
- Ask before anything public, destructive or irreversible. Never merge, release or push to `main`.
- Before ending: rewrite `PROGRESS.md`, commit on the task branch, put the verify summary in the PR body.

## Lessons
<!-- One line per repeated mistake, added by retro, pruned at each milestone. -->
