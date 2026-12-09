# 0002: Server-sequenced operation log with server-confirmed exclusive operations

- Status: accepted
- Date: 2026-12-08

## Context
Staff and managers edit offline. Some edits commute (availability, preferences, new shifts); others compete for a scarce resource (the last slot of a shift, a person's time). A merge that only guarantees convergence can still converge to a double booking.

## Decision
Every device keeps an append-only local log. The server keeps one totally ordered ledger. Operations are split into two classes. Non-exclusive operations are applied on the device at once and merged as last-writer-wins registers ordered by hybrid logical timestamps, so their result is independent of delivery order. Exclusive operations stay pending on the device and are confirmed or rejected by the ledger, which checks them one at a time against the canonical state. Devices fold the ledger log to get the confirmed state.

## Alternatives rejected
- A pure CRDT for everything: converges, but cannot enforce capacity or no-overlap without coordination.
- Server-only editing: safe, but nothing works offline.
- Last-writer-wins for claims: used as the evaluation baseline (spec H1) because it loses claims and double-books.

## Consequences
Exclusive actions need connectivity to finish; the app must show pending and rejected states clearly. The ledger is a single serialization point, which is fine for one cafe and is the scaling limit to revisit for multi-location use.

## Enforcement
Acceptance tests in `acceptance/sync-engine.test.js`, `acceptance/sync-scenarios.test.js` and `acceptance/server-api.test.js` (randomized histories, invariant checker independent of the engine).
