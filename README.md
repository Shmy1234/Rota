# Rota | Offline scheduling with explicit consistency

**Two offline workers can claim the last shift. Only one can be confirmed.**
Rota combines durable local replicas and hybrid logical clocks with a single server ledger that preserves scheduling constraints and returns an explicit verdict for every exclusive action.

**TypeScript / React / Vite / Fastify / SQLite companion** | **[25-person scheduling benchmark](docs/cafe-week.md)** | **Seeded conflict simulation + measured HTTP behavior**

[Sahil Regonda](https://github.com/Shmy1234) | [Interactive tour](#60-second-interactive-demo) | [Engineering specification](docs/spec.md)

![Week grid as Maya the manager on the warm paper palette, with the sync strip above and sync activity on the right](docs/images/schedule-desktop-dark.png)

## In short

*Offline workforce scheduling.* I built Rota, a scheduling app that lets employees request shifts without an internet connection. I implemented offline synchronization and server-side conflict handling so two employees can't be confirmed for the same last available slot. I tested the synchronization logic across two hundred randomized offline simulations, and the schedule copies converged in every run.

**Walkthrough video:** [watch the two-minute demo](docs/media/walkthrough.mp4). It walks through the real app, the key code and the measured results, with music, sound effects and burned-in captions. An [SRT copy](docs/media/walkthrough.srt) and the [image credits](docs/media/walkthrough-credits.md) are alongside.

## Headline Performance & Verification Metrics

| Result | Value | Label | Produced by |
|---|---|---|---|
| Engine acceptance tests passing (200 randomized offline histories converge, no hard-constraint violation, no lost edit, same seed gives same log, 9 scenarios) | 14 of 14 | simulated (seeded histories, in-memory ledger) | `node --test --test-concurrency=1 acceptance/sync-engine.test.js acceptance/sync-scenarios.test.js` |
| Time for the 200-history convergence test | 6.3 s | measured, one run on Windows 11, Node 26.13.1, other work running on the machine, not the CI runner | same command |
| Concurrent claim race over HTTP (two offline clients, one slot) | exactly one confirmed, one rejected `capacity_full` | measured, in-process Fastify server | `node --test server/test/app.test.js` |
| Unit, server and web-logic tests (core, sync, server, seed, web) | 125 of 125 passing | measured | `node --test packages server web` |
| Mobile companion claim workflow (SQLite replica store via `node:sqlite`, two offline claims, restart, one confirmed, one `capacity_full`) | 1 of 1 passing | measured, no device | `node --test app/test` |
| Two-phone demo in Chrome, both reconnection orders against the running server | first phone to reconnect confirmed, the other rejected `capacity_full`, in both orders | measured, local Chrome via Playwright | `node scripts/check-demo.cjs` (needs `npm run demo`; set `ROTA_WEB_URL` if Vite uses another port) |
| Responsive overflow and axe check in Chrome (login, manager and staff schedule, my shifts, swaps, availability, `#/demo`; 1440 px and 375 px; the script's two theme passes now render the one fixed palette) | 0 of 28 checks with axe WCAG 2.x A/AA violations or horizontal overflow | measured, local Chrome via Playwright + axe-core against the seeded dev server; axe alone does not establish WCAG conformance | `node scripts/check-a11y.cjs` (set `ROTA_AXE` to an axe-core path if it is not installed) |

The two browser scripts need Chrome and load Playwright and axe-core from `ROTA_PLAYWRIGHT` and `ROTA_AXE` when those are set; neither is a dependency of this repo.

The local verification run used PostgreSQL 18 and OR-Tools on Windows. Device behavior remains unverified.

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

## Showcase site and motion

The Next.js site in `site/` wraps the engine in a signed-in workspace with a library, schedule, shifts, availability, sync demo and copilot. Run it with `cd site; npm install; npm run dev`, or the guest demo from the sign-in page.

The dashboard opens on a short sunrise banner: the sky warms, the sun clears the hills, clouds drift, and the seven day slots fill in as the week gets staffed. On the homepage the same scene rises as you scroll. All motion stops under `prefers-reduced-motion`.

| Desktop dashboard | Mobile dashboard (390 px) |
| --- | --- |
| ![Dashboard with the sunrise banner beside the greeting and the measured metric cards below](docs/images/site-dashboard-desktop.png) | ![Dashboard at 390 px with the sunrise strip above the greeting](docs/images/site-dashboard-mobile.png) |

## 60-Second Interactive Demo

Requires Node 26 or later.

```powershell
npm install; npm run demo
```

`npm run demo` starts the API with a seeded cafe week (42 shifts next week, 35 slots pre-assigned, the rest open to claim) and the web app, then opens the browser. Sign in as Maya (manager) or any staff member using the buttons on the login page, or open `#/demo` for the two-phone conflict demo.

Follow this one-minute path: **Schedule** (queue an offline action) | **`#/demo`** (Step through the race, then reverse the reconnect order) | **`#/results`** (inspect the architecture and recorded evidence cards). Results are recorded README evidence, not a live test run.

## Verification & Reproducibility

Use Node 26, Python 3.11 and PostgreSQL binaries. Set PG_BIN to the directory containing initdb and pg_ctl if outside the Windows PostgreSQL 18 default. On Linux run as a non-root user. In PowerShell run

```powershell
npm ci
npm ci --prefix server/postgres
npm ci --prefix app
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-solver.txt
bash ./verify --fast
npm run build
```

On Linux use `.venv/bin/python`. The test runner creates disposable loopback databases and enables all acceptance cases. Jest Expo runs serially after the Node tests. See [local evidence](PROGRESS.md).

## Manager workflow

Run `npm run demo` and sign in as Maya. Choose Generate schedule on the seeded week, review the coverage, late shift spread and proposed assignments, then publish the week. Generation reads confirmed data. Publication queues one operation and the ledger can reject a stale proposal atomically. Demo staff have 35-hour weekly limits and daily 06:00 to 22:00 availability.

On a seeded cafe week, greedy scheduling scored 26 and CP-SAT proved the minimum of 10. Both filled all 56 slots. Run `node scripts/solver-benchmark.js` for the [independent checks, lower bound and timings](docs/cafe-week.md).

The Python child uses one CP-SAT worker. Without OR-Tools it tries a bounded search for full feasible coverage. Timeout without a solution returns unknown. Install the solver requirements for optimization and the full test suite.

## Local limits

- Use a private fixture and a random TOKEN_SECRET of at least 32 bytes outside the demo. Set LEDGER_STORE=postgres and DATABASE_URL for PostgreSQL. DATA_FILE ending in .sqlite selects SQLite in file mode.
- Access tokens expire after 12 hours. Refresh tokens rotate once per use with an absolute 30-day deadline. Logout revokes refresh. Issued access tokens remain valid until expiry. PostgreSQL and SQLite keep SHA-256 refresh digests in rota_sessions alongside the ledger. A file journal uses a separate SQLite database at DATA_FILE.sessions.sqlite. Preserve that file across restarts. Memory-only runs lose sessions on exit. Web sessions use local storage. Mobile secrets use SecureStore.
- The Expo exports are JavaScript bundles. Native builds and physical airplane-mode recovery remain unverified.
