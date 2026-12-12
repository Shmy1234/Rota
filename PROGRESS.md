# PROGRESS (rewrite each session; newest state only)

## Current goal
Release readiness on `work/release-readiness`: reconcile offline swaps with conflicting approvals, one authoritative winner and durable recovery (Web + React Native).

## Delivered
- `memoryLedgerStore` transactions are atomic: journal events are staged and committed only on success; an undo log reverts bindings, outcomes, last sequences and log entries on any throw. A rejected first batch with a sequence gap no longer binds the device or writes the journal.
- Test that an offline `accept_swap` and an offline `withdraw_swap` on one swap settle on one confirmed winner (`swap_closed` for the loser), and that the winner and both idempotent replays survive journal recovery.
- Upstream audit: `docs/upstream-audit.md` (Automerge, Yjs benchmark only; OR-Tools deferred to solver).

## Verification (measured, 2026-12-12)
- `node --test packages/sync/test/*.test.js server/test/*.test.js`: 40 pass, 0 fail (3 new tests; 2 failed before the fix).
- `./verify --fast`: PASS (node-types skipped: no typecheck script).

## Gaps
- If `journal.append` throws mid-flush, memory is committed but the file journal may be partial; needs fsync-batched single write.
- `app/` still has no React Native or Expo dependencies; no native claims.
- PostgreSQL store and OR-Tools solver unbuilt.

## Next gate
Single-write journal commit with crash test, then React Native swap screens behind the same `@rota/sync` replica.
