# Rota

Offline-first shift scheduling for a small cafe: everyone keeps working without signal, and a shift is never shown as confirmed until the server has checked it against everything else.

[screenshot: week grid as a manager, with open slots and one pending claim]

## Problem

Part-time staff change their availability every week, claim open shifts and swap shifts from their phones, often with no signal. Ordinary offline sync merges concurrent edits silently, so two people can both "get" the last slot of a shift, or one person can end up on two overlapping shifts, and nobody notices until the shift starts.

## What it does

- **Local-first replicas.** Every action is written to a durable local log first. Non-exclusive edits (create shift, availability, preferences, propose swap) apply on the device at once and merge deterministically with timestamped registers and hybrid logical clocks.
- **Server-confirmed exclusive actions.** Claim, assign, unassign, cancel, accept, decline and withdraw a swap, and publish stay *pending* on the device until the server's ledger confirms or rejects them, with one of 13 specific reasons (`capacity_full`, `overlap`, `min_rest`, `max_hours`, `swap_closed`, ...).
- **Idempotent sync.** Operations carry a client id and a gapless sequence number. A lost response followed by a resubmission changes nothing.
- **Web app (React, Vite, TypeScript).** Schedule grid with coverage summary, claim and swap flows, availability editor, manager tools (create, assign, unassign, cancel), and a sync badge that always shows online/offline state, last sync and the number of pending actions. Rejected actions are listed with a plain-language reason.
- **Two-phone conflict demo** at `#/demo`: Cal and Dee go offline, both claim the single last slot, reconnect, and the server confirms exactly one.

[screenshot: two-phone conflict demo after reconnect, one confirmed and one rejected]

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI] --> Device[Device wrapper: offline toggle, auto-sync]
    Device --> Replica["@rota/sync replica: local log, confirmed and local views"]
    Replica --> Store[(localStorage store)]
  end
  Replica -- "POST /v1/ops, GET /v1/ops" --> API[Fastify API: auth, limits, error codes]
  API --> Ledger["@rota/sync ledger: one total order, idempotent outcomes"]
  Ledger --> Core["@rota/core: pure fold, checks and hybrid clock"]
  Ledger --> Journal[(append-only journal file)]
  Replica --> Core
```

Dependencies point one way: `web -> sync -> core` and `server -> sync -> core`. `core` has no I/O, clock or randomness; time is injected. Decisions are in `docs/adr/`, the full specification in `docs/spec.md`.

## Quick start

Requires Node 26 or later.

```powershell
npm install
npm run demo
```

`npm run demo` starts the API with a seeded cafe week (42 shifts next week, 35 slots pre-assigned, the rest open to claim) and the web app, then opens the browser. Sign in as Maya (manager) or any staff member using the buttons on the login page, or open `#/demo` for the two-phone conflict demo.

Run the tests:

```powershell
npm test
$env:ACCEPTANCE_RUN_PENDING = "1"; npm test
```

The second command runs the owner-controlled acceptance tests for real; see limitations.

## Results

| Result | Value | Label | Produced by |
|---|---|---|---|
| Engine acceptance tests passing (200 randomized offline histories converge, no hard-constraint violation, no lost edit, same seed gives same log, 9 scenarios) | 14 of 14 | simulated (seeded histories, in-memory ledger) | `ACCEPTANCE_RUN_PENDING=1 node --test acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js` |
| Time for the 200-history convergence test | 6.4 s | measured, one run on a Windows 11 developer machine, Node 26.13.1, not the CI runner | same command |
| Concurrent claim race over HTTP (two offline clients, one slot) | exactly one confirmed, one rejected `capacity_full` | measured, in-process server | `node --test server/test/app.test.js` |
| Unit and server tests (core, sync, server, seed) | 96 of 96 passing | measured | `node --test packages server` |

No solver, PostgreSQL or real-device numbers exist yet, so none are reported.

## Limitations

- **Schedule generation is not built.** The OR-Tools solver (Milestone 2) and the generate-and-publish flow are specified in `docs/spec.md` but not implemented. The manager assigns and unassigns by hand.
- **The server is not backed by PostgreSQL yet.** It keeps the ledger in memory and can journal every acknowledged outcome to an append-only file (`DATA_FILE`). The server acceptance tests need PostgreSQL and are not run here.
- **Web only.** The Expo app and an Android emulator run are not built. The web app stores its replica in `localStorage`, not SQLite, so nothing here is evidence of native offline behaviour.
- **Offline mode is simulated by a toggle** in the app (plus real network failures). Persistence across reloads is covered by the replica log; the toggle itself resets on reload.
- **Acceptance activation is pending.** The 14 engine tests pass but are still marked as strict expected failures in `acceptance/`, so plain `npm test` reports them as failures until the owner removes the marker.
- Demo logins are the fixture's demo passwords, shown on the login page. Do not reuse this setup for real data.
