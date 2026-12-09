# PROGRESS (rewrite each session; newest state only; under 60 lines)

## Current goal
Milestone 1 (sync engine and server confirmation): tickets #5 to #17, one PR each, stacked.

## Done (verified: `node --test` green, `./verify --full` green except the guard on the lockfile)
- #5 PR #18 `agent/5-core-values`: @rota/core parsing, hybrid logical clock, stamp order (protected-change, lockfile).
- #6 PR #19 `agent/6-core-fold`: model, non-exclusive fold, registers. Base is #18.
- #7 PR #20 `agent/7-core-assign`: claim, assign, unassign, cancel checks. Base is #19.
- #8 PR #21 `agent/8-core-swaps`: swaps and publish. Base is #20.
- #9 PR #22 `agent/9-sync-ledger`: ledger, memory store, direct transport, `replayEntry` in core (protected-change, lockfile). Base is #21.
- Chain merges in order #18 to #22. Guard reports only the inherited lockfile change on stacked PRs.

## In progress
Nothing open. Stopped at the budget rule (context above half, weekly usage near 60%).

## Next (max 5, ordered)
1. #10 replica (`agent/10-sync-replica` from `agent/9-sync-ledger`): memoryReplicaStore, createReplica, view, status, sync loop.
2. #11 run `ACCEPTANCE_RUN_PENDING=1 npm test` for the 14 engine tests, fix in packages/**, report ready for activation.
3. #12 tooling, then #13 to #17 server (dependencies and PostgreSQL CI service approved by the owner, protected-change PRs).
4. Open PRs with `.factory/scripts/open-rota-pr.ps1` in the terminal panel; bodies in `.factory/state/rota-pr<N>-body.md`.

## Decisions made
- Argon2id and HS256 use `node:crypto`. Plain JavaScript with runtime parsing.
- Core model is event-sourced: ledger state is rebuilt from the log with `replayEntry`; store port is `transaction(tx)` with clientPerson, bindClient, outcomeOf, lastClientSeq, head, read, record.
- Batch refusals (parse, gap, mismatch, device binding) happen before any write; they throw typed errors the server maps to 400, 409, 403.
- To confirm with owner (in PR #21 body): swap_closed last for accept per FR-13 order; publish skips already-confirmed items and the rejection carries an `item` index; managers may withdraw any swap but not accept or decline others'.
- The "same local date" shift rule and availability-inside-date rule are enforced in the fold.
- Spec has 12 operation types; issue text says 13 in two places.

## Gotchas / do not
- Never set `GUARD_ALLOW_PROTECTED`; auto mode denies it. Lockfile edits are owner-approved only as `npm install` output, label protected-change.
- Node 26 or later. No local PostgreSQL installed; server acceptance needs CI or a Codespace.
- Formatting is not enforced until #12; lines in tests exceed 100 characters and Prettier will rewrite them then.

## How to verify
`./verify --fast`; pending tests for real: `ACCEPTANCE_RUN_PENDING=1 npm test`.

## Open questions for human
Spec open questions in `docs/spec.md`; the three decisions above.
