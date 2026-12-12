# Rota

Offline-first shift scheduling for a small cafe: everyone keeps working without signal, and a shift is never shown as confirmed until the server has checked it against everything else.

![Week grid as a manager in dark theme, showing open barista slots and one pending offline assignment](docs/images/schedule-desktop-dark.png)

## Problem

Part-time staff change their availability every week, claim open shifts and swap shifts from their phones, often with no signal. Ordinary offline sync merges concurrent edits silently, so two people can both "get" the last slot of a shift, or one person can end up on two overlapping shifts, and nobody notices until the shift starts.

## What it does

- **Local-first replicas.** Every action is written to a durable local log first. Non-exclusive edits (create shift, availability, preferences, propose swap) apply on the device at once and merge deterministically with timestamped registers and hybrid logical clocks.
- **Server-confirmed exclusive actions.** Claim, assign, unassign, cancel, accept, decline and withdraw a swap, and publish stay *pending* on the device until the server's ledger confirms or rejects them, with one of 13 specific reasons (`capacity_full`, `overlap`, `min_rest`, `max_hours`, `swap_closed`, ...).
- **Idempotent sync.** Operations carry a client id and a gapless sequence number. A lost response followed by a resubmission changes nothing.
- **Web app (React, Vite, TypeScript).** Schedule grid with role and open-slot filters, keyboard grid navigation, coverage summary, shift claims and preferences, swap flows, multi-window availability editor, manager modal and controls (create, assign, unassign, cancel), dark/light themes, and a sync badge that always shows online/offline state, last sync and pending actions. Rejected actions are listed with a plain-language reason.
- **Two-phone conflict demo** at `#/demo`: Cal and Dee go offline, both claim the single last slot, reconnect, and the server confirms exactly one.

![Two-phone conflict demo after reconnect, with Cal confirmed by the server and Dee rejected with capacity_full](docs/images/demo-conflict-dark.png)

### Light theme and mobile layout

| Light theme (1440 px desktop) | Mobile layout (375 px) |
|---|---|
| ![Week grid in light theme at 1440 px](docs/images/schedule-desktop-light.png) | ![Week grid in dark theme at 375 px mobile width with an offline pending staff claim](docs/images/schedule-mobile-dark.png) |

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

Run the tests and web build:

```powershell
npm test
npm run build
```

`npm test` runs the unit, server, web-logic and 14 activated engine acceptance tests (plus 21 expected-failure acceptance tests for the unbuilt PostgreSQL store and solver).

## Results

| Result | Value | Label | Produced by |
|---|---|---|---|
| Engine acceptance tests passing (200 randomized offline histories converge, no hard-constraint violation, no lost edit, same seed gives same log, 9 scenarios) | 14 of 14 | simulated (seeded histories, in-memory ledger) | `node --test --test-concurrency=1 acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js` |
| Time for the 200-history convergence test | 4.1 s | measured, one run on Windows 11, Node 26.13.1, not the CI runner | same command |
| Concurrent claim race over HTTP (two offline clients, one slot) | exactly one confirmed, one rejected `capacity_full` | measured, in-process Fastify server | `node --test server/test/app.test.js` |
| Unit, server and web-logic tests (core, sync, server, seed, web) | 125 of 125 passing | measured | `node --test packages server web` |
| Full test command (`npm test`, including 14 activated engine tests and 21 expected-failure Postgres/solver tests) | 160 of 160 passing (0 failures) | measured | `npm test` |
| Responsive layout overflow and axe accessibility check in Chrome (1440 px desktop and 375 px mobile, dark and light themes across all views and `#/demo`) | 0 px horizontal overflow (`scrollWidth <= innerWidth`), 0 axe-core WCAG 2.2 AA violations across 34 view/theme/viewport checks | measured, local Chrome via Playwright + axe-core against seeded server + Vite preview | Playwright + axe-core verification script |

No solver, PostgreSQL or real-device numbers exist yet, so none are reported.

## Limitations

- **Schedule generation is not built.** The OR-Tools solver (Milestone 2) and the generate-and-publish flow are specified in `docs/spec.md` but not implemented. The manager assigns and unassigns by hand.
- **The server is not backed by PostgreSQL yet.** It keeps the ledger in memory and can journal every acknowledged outcome to an append-only file (`DATA_FILE`). The 11 server acceptance tests and 10 solver/publish acceptance tests stay marked as expected failures until PostgreSQL and the solver exist.
- **Web only.** The Expo app and an Android emulator run are not built. The web app stores its replica in `localStorage`, not SQLite, so nothing here is evidence of native offline behaviour.
- **Offline mode is simulated by a toggle** in the app (plus real network failures). Persistence across reloads is covered by the replica log; the toggle itself resets on reload.
- Demo logins are the fixture's demo passwords, shown on the login page. Do not reuse this setup for real data.
