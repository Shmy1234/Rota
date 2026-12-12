# Upstream audit (2026-12-12)

Sources: cached metadata in `../.plans/build/upstream/*.json` and raw files at the pinned commits. Nothing copied.

| Upstream | Commit / activity | License | Runtime deps | Files and functions read | Decision |
|---|---|---|---|---|---|
| automerge/automerge | `75aac8a`, pushed 2026-12-11 | MIT | Rust core (flate2, leb128, ed25519-dalek, hexane), JS via WASM | `rust/automerge/src/sync.rs`: `SyncDoc::generate_sync_message`, `receive_sync_message`, `Message::encode/decode` | Benchmark only. CRDT merge converges but cannot enforce exclusive capacity, which ADR 0002 requires the server to confirm. |
| yjs/yjs | `bedef42`, pushed 2026-12-09 | MIT (repo reports NOASSERTION; LICENSE file is MIT) | `lib0` | `src/utils/StructStore.js`: `StructStore`, `getStateVector`; `src/utils/updates.js` merge helpers | Benchmark only for state-vector incremental sync size. Not adopted. |
| google/or-tools | pushed 2026-12-11 (GitHub API; no local cache) | Apache-2.0 | C++ core, Python wheel | Not read this session | Defer to Milestone 2 solver (CP-SAT, child process, JSON in/out). |

Compute: all CPU, no GPU. Automerge and Yjs run in Node on 2 vCPU; OR-Tools wheel installs on CPU.

## Contracts kept by Rota
- Server-sequenced append-only log; exclusive operations (`claim_shift`, `assign`, `accept_swap`, `withdraw_swap`, `decline_swap`, ...) are confirmed or rejected by the ledger in arrival order. The first applied wins; later conflicting ones get a stable reason (`swap_closed`, `capacity_full`).
- Idempotency: the same `(clientId, clientSeq)` returns the stored outcome, also after journal replay.
- A ledger transaction is atomic: journal events are staged and appended only after the work returns; a throw reverts every staged map and log change (undo log in `memoryLedgerStore`).

## Test plan
- `packages/sync/test/ledger.test.js`: gap rollback, throwing transaction rollback, offline accept vs withdrawal winner surviving journal replay.
- Pending: benchmark incremental sync bytes against an Automerge/Yjs baseline (simulated workload, labeled).
