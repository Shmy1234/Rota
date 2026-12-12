# Rota | Offline scheduling with explicit consistency

**Two offline workers can claim the last shift. Only one can be confirmed.**
Rota combines durable local replicas and hybrid logical clocks with a single server ledger that preserves scheduling constraints and returns an explicit verdict for every exclusive action.

**TypeScript / React / Vite / Fastify / SQLite companion** | **161 recorded passing tests** | **Seeded conflict simulation + measured HTTP behavior**

[Sahil Regonda](https://github.com/Shmy1234) | [Interactive tour](#60-second-interactive-demo) | [Engineering specification](docs/spec.md)

![Week grid as Maya the manager on the warm paper palette, with the sync strip above and sync activity on the right](docs/images/schedule-desktop-dark.png)

## Headline Performance & Verification Metrics

| Result | Value | Label | Produced by |
|---|---|---|---|
| Engine acceptance tests passing (200 randomized offline histories converge, no hard-constraint violation, no lost edit, same seed gives same log, 9 scenarios) | 14 of 14 | simulated (seeded histories, in-memory ledger) | `node --test --test-concurrency=1 acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js` |
| Time for the 200-history convergence test | 6.3 s | measured, one run on Windows 11, Node 26.13.1, other work running on the machine, not the CI runner | same command |
| Concurrent claim race over HTTP (two offline clients, one slot) | exactly one confirmed, one rejected `capacity_full` | measured, in-process Fastify server | `node --test server/test/app.test.js` |
| Unit, server and web-logic tests (core, sync, server, seed, web) | 125 of 125 passing | measured | `node --test packages server web` |
| Mobile companion claim workflow (SQLite replica store via `node:sqlite`, two offline claims, restart, one confirmed, one `capacity_full`) | 1 of 1 passing | measured, no device | `node --test app/test` |
| Full test command (`npm test`, including 14 activated engine tests and 21 expected-failure Postgres/solver tests) | 161 of 161 passing (0 failures) | measured | `npm test` |
| Two-phone demo in Chrome, both reconnection orders against the running server | first phone to reconnect confirmed, the other rejected `capacity_full`, in both orders | measured, local Chrome via Playwright | `node scripts/check-demo.cjs` (needs `npm run demo`; set `ROTA_WEB_URL` if Vite uses another port) |
| Responsive overflow and axe check in Chrome (login, manager and staff schedule, my shifts, swaps, availability, `#/demo`; 1440 px and 375 px; the script's two theme passes now render the one fixed palette) | 0 of 28 checks with axe WCAG 2.x A/AA violations or horizontal overflow | measured, local Chrome via Playwright + axe-core against the seeded dev server; axe alone does not establish WCAG conformance | `node scripts/check-a11y.cjs` (set `ROTA_AXE` to an axe-core path if it is not installed) |

The two browser scripts need Chrome and load Playwright and axe-core from `ROTA_PLAYWRIGHT` and `ROTA_AXE` when those are set; neither is a dependency of this repo.

No solver, PostgreSQL or real-device numbers exist yet, so none are reported.

## Problem

Part-time staff change their availability every week, claim open shifts and swap shifts from their phones, often with no signal. Ordinary offline sync merges concurrent edits silently, so two people can both "get" the last slot of a shift, or one person can end up on two overlapping shifts, and nobody notices until the shift starts.

## Key Engineering Highlights & Tradeoffs

- **Local-first replicas.** Every action is written to a durable local log first. Non-exclusive edits (create shift, availability, preferences, propose swap) apply on the device at once and merge deterministically with timestamped registers and hybrid logical clocks.
- **Server-confirmed exclusive actions.** Claim, assign, unassign, cancel, accept, decline and withdraw a swap, and publish stay *pending* on the device until the server's ledger confirms or rejects them, with one of 13 specific reasons (`capacity_full`, `overlap`, `min_rest`, `max_hours`, `swap_closed`, ...).
- **Idempotent sync.** Operations carry a client id and a gapless sequence number. A lost response followed by a resubmission changes nothing.
- **Web app (React, Vite, TypeScript).** Schedule grid with role and open-slot filters, keyboard grid navigation, coverage summary, shift claims and preferences, swap flows, multi-window availability editor, manager modal and controls (create, assign, unassign, cancel), a mobile agenda with bottom navigation, a claim confirmation sheet, a pending actions page, and a sync badge that always shows online/offline state, last sync and pending actions. Rejected actions are listed with a plain-language reason.
- **Two-phone conflict demo** at `#/demo`: Cal and Dee go offline, both claim the single last slot, reconnect, and the server confirms exactly one. Play, Pause, Step and Reset drive two real replicas against the running HTTP server; only the disconnect is simulated. You pick which phone reconnects first, and that phone wins.

![Two-phone conflict demo after reconnect, with Cal confirmed by the server and Dee rejected with capacity_full](docs/images/demo-conflict-dark.png)

### Staff view and mobile layout

| Available shifts (1440 px) | My shifts agenda (390 px) |
|---|---|
| ![Available shifts for Cal at 1440 px, filtered to open barista slots](docs/images/schedule-desktop-light.png) | ![My shifts agenda for Cal at 390 px with the sync strip and bottom navigation](docs/images/schedule-mobile-dark.png) |

| Claim sheet (390 px) | Two-phone demo (390 px) |
|---|---|
| ![Claim confirmation sheet at 390 px stating that the claim stays pending until the server checks it](docs/images/claim-sheet-mobile.png) | ![Two-phone demo at 390 px with the phone switcher after reconciliation](docs/images/demo-conflict-mobile.png) |

## System Architecture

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

| Module | Responsibility |
|---|---|
| [packages/core](packages/core) | Pure domain fold, constraint checks and hybrid logical clock |
| [packages/sync](packages/sync) | Replica log, confirmed/local views and ordered ledger |
| [server](server) | Fastify transport, authentication and append-only journal |
| [web](web) | React schedule, conflict demo and Results view |
| [app](app) | SQLite companion workflow; native screens remain future work |

**Tradeoff:** HLC registers let non-exclusive edits merge deterministically. Exclusive scheduling decisions wait for the single ledger: this sacrifices offline confirmation to prevent double booking. Client ID plus gapless sequence numbers make retries idempotent; the first ledger arrival wins, rather than the fastest device clock.

Dependencies point one way: `web -> sync -> core` and `server -> sync -> core`. `core` has no I/O, clock or randomness; time is injected. Decisions are in `docs/adr/`, the full specification in `docs/spec.md`.

## How a conflict resolves

```mermaid
sequenceDiagram
  participant Cal as Cal's phone (replica)
  participant Server as Server ledger
  participant Dee as Dee's phone (replica)
  Note over Cal,Dee: Both offline. Each queues claim_shift locally: pending, slot still open
  Cal->>Server: POST /v1/ops (claim, clientSeq 1)
  Server-->>Cal: confirmed, seq n
  Dee->>Server: POST /v1/ops (claim, clientSeq 1)
  Server-->>Dee: rejected, capacity_full
  Cal->>Server: GET /v1/ops after cursor
  Server-->>Cal: same ordered log as Dee
  Note over Cal,Dee: Both show Cal confirmed. Dee's claim stays rejected with its reason
```

The ledger checks exclusive actions in one total order, so the first claim to arrive takes the slot whatever the device clocks say. Neither phone shows a claim as confirmed until it has the server's verdict.

## 60-Second Interactive Demo

Requires Node 26 or later.

```powershell
npm install; npm run demo
```

`npm run demo` starts the API with a seeded cafe week (42 shifts next week, 35 slots pre-assigned, the rest open to claim) and the web app, then opens the browser. Sign in as Maya (manager) or any staff member using the buttons on the login page, or open `#/demo` for the two-phone conflict demo.

Follow this one-minute path: **Schedule** (queue an offline action) | **`#/demo`** (Step through the race, then reverse the reconnect order) | **`#/results`** (inspect the architecture and recorded evidence cards). Results are recorded README evidence, not a live test run.

## Verification & Reproducibility

Run the tests and web build:

```powershell
npm test
npm run build
```

Repository checks: `bash ./verify --fast`, `python scripts/guard.py docs`, and `python scripts/guard.py hygiene`.

`npm test` runs the unit, server, web-logic, companion and 14 activated engine acceptance tests (plus 21 expected-failure acceptance tests for the unbuilt PostgreSQL store and solver).

## Scope & Limitations

- **Schedule generation is not built.** The OR-Tools solver (Milestone 2) and the generate-and-publish flow are specified in `docs/spec.md` but not implemented. The manager assigns and unassigns by hand.
- **The server is not backed by PostgreSQL yet.** It keeps the ledger in memory and can journal every acknowledged outcome to an append-only file (`DATA_FILE`). The 11 server acceptance tests and 10 solver/publish acceptance tests stay marked as expected failures until PostgreSQL and the solver exist.
- **No native app yet.** `app/` holds only the mobile companion's claim workflow and its SQLite store, tested on Node with `node:sqlite` standing in for `expo-sqlite`. The Expo screens and an Android emulator run are not built (see `.plans/rota-mobile-design-spec.md`). The web app stores its replica in `localStorage`, so nothing here is evidence of on-device offline behaviour.
- **Offline mode is simulated by a toggle** in the app (plus real network failures). Persistence across reloads is covered by the replica log; the toggle itself resets on reload.
- Demo logins are the fixture's demo passwords, shown on the login page. Do not reuse this setup for real data.
