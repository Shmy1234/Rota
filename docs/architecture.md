# Rota architecture

Status: approved with the v0.1 spec on 2026-12-08. Milestone 1 components are described in full; later components at the level their first ticket needs.

## Components and layout
| Path | Package | Role | Milestone |
|---|---|---|---|
| `packages/core/` | `@rota/core` | Pure domain: parsing of operations and fixtures into frozen values, state fold, register merge, hybrid logical clock arithmetic, hard-constraint checks, week and rest arithmetic. No I/O, no clock, no randomness. | 1 |
| `packages/sync/` | `@rota/sync` | The acceptance seam. Replica (local log, view, sync loop), ledger (serial processing, confirmation, outcomes), store ports with in-memory implementations, direct and HTTP transports. Depends on `@rota/core` only; `fetch` and clocks are injected. | 1 |
| `server/` | `@rota/server` | Fastify HTTP API, authentication (Argon2id, HS256 tokens), PostgreSQL ledger store and migrations, fixture reset command, solver adapter (Milestone 2), configuration, composition root. | 1, 2 |
| `solver/` | `rota_solver` (Python) | OR-Tools CP-SAT model behind the JSON contract; a root `pyproject.toml` is added with it. | 2 |
| `app/` | `@rota/app` | Expo (React Native, JavaScript) app: screens, SQLite replica store, HTTP transport wiring. | 3 |
| `acceptance/` | none | Human-owned tests, their support code and fixtures. | 1, 2 |

The repository is one npm workspace (`packages/*`, `server`, `app`). Node.js 26 LTS, ES modules.

## Dependency direction
```
app ──► sync ──► core
server ──► sync ──► core
server ─ ─ process boundary (JSON on stdin/stdout) ─ ─► solver
```
`core` imports nothing from the repository or from I/O libraries. `sync` never imports Fastify, PostgreSQL, SQLite or React Native; those live in adapters inside `server` and `app` that implement the store ports. Cycles fail review.

## Data model
Organization (one row), people, clients (device id to person), ledger log, outcomes, and the folded canonical state: shifts, assignments, availability, preferences, swaps. Ids are client-generated opaque strings (UUIDs in the app, readable ids in fixtures).

PostgreSQL schema (Milestone 1, forward-only migrations with `node-pg-migrate`):
| Table | Key and constraints |
|---|---|
| `org` | single row: `timezone`, `min_rest_minutes` |
| `people` | `id` PK; `kind` CHECK manager or staff; `roles text[]`; `max_weekly_minutes` CHECK > 0; `username` UNIQUE; `password_hash` (Argon2id, encoded) |
| `clients` | `client_id` PK; `person_id` FK |
| `ledger` | `seq bigint` identity PK; UNIQUE (`client_id`, `client_seq`); `actor_id`; `hlc_wall_ms bigint`; `hlc_counter int`; `type`; `payload jsonb` |
| `outcomes` | PK (`client_id`, `client_seq`); `payload_hash`; `outcome`; `seq` nullable FK; `reason` nullable |
| `shifts` | `id` PK; `role`; `starts_at`, `ends_at` timestamptz CHECK end after start; `capacity` CHECK 1..10; `undesirable`; `cancelled` |
| `assignments` | PK (`shift_id`, `person_id`); copies of the shift interval; `EXCLUDE USING gist (person_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` (needs `btree_gist`) as a second line of defence for INV-1 |
| `availability` | PK (`person_id`, `date`); `windows jsonb`; winning `hlc_*`, `client_id`, `client_seq` |
| `preferences` | PK (`person_id`, `shift_id`); `preference`; winning timestamp columns |
| `swaps` | `id` PK; proposer, shift, counterparty, counter shift; `status` CHECK open, accepted, declined, withdrawn |

## Operation-log format
Device-local log (one record per operation, SQLite on the device, a map in memory):
```
client_seq   integer, 1.. without gaps        observed_seq  ledger position last pulled
hlc          { wallMs, counter }               type, payload operation as specified
status       pending | accepted | confirmed | rejected
seq, reason  filled from the outcome
```
Device metadata: `client_id`, `actor_id`, pull `cursor`, last `hlc`. Pulled ledger entries are folded into the confirmed state and kept for the cursor; the device may compact them into a snapshot.

Wire format, push request: `{ clientId, ops: [{ clientSeq, hlc, observedSeq, type, payload }] }`; response: `{ results: [{ clientSeq, outcome, seq?, reason? }] }`. Pull response: `{ entries: [{ seq, clientId, clientSeq, actorId, hlc, type, payload }], head }`.

Register order: `(hlc.wallMs, hlc.counter, clientId, clientSeq)` compared lexicographically, greatest wins. The ledger rejects a non-exclusive operation whose `wallMs` is more than 24 hours ahead of its own clock (`invalid`) so one wrong device clock cannot win every register.

## State machine of an exclusive action (on the device)
```
             submit (written to local log)
                       │
                       ▼
                 ┌──────────┐  transport error or lost response
                 │ pending  │◄──────────────────────────────┐
                 └────┬─────┘───────────────────────────────┘
          ledger confirms │ ledger rejects (reason)
                 ┌────────┴────────┐
                 ▼                 ▼
           ┌──────────┐      ┌──────────┐
           │confirmed │      │ rejected │
           └──────────┘      └──────────┘
```
`pending` is shown in the pending list and never in the confirmed or local state. `confirmed` and `rejected` are terminal. Resubmission after a lost response is safe because the ledger deduplicates on (`client_id`, `client_seq`). A non-exclusive operation follows the same machine with `accepted` in place of `confirmed`; it is applied to the local state while pending and removed from it if rejected.

Swap lifecycle on the ledger: `open` to exactly one of `accepted`, `declined`, `withdrawn`; the three transitions are exclusive operations, so a race between accept and withdraw has exactly one winner.

## Consistency and concurrency
- Every push is one PostgreSQL transaction holding a transaction-scoped advisory lock for the organization, at READ COMMITTED. Operations are processed one by one inside it; the response is sent after commit. A crash before commit leaves nothing; the device resubmits.
- The in-memory ledger serializes submissions with a promise queue, so concurrent `submit` calls behave as the PostgreSQL path does.
- Exclusive checks run in `core` against the folded state; the database constraints (capacity is checked in code, overlap also by the exclusion constraint) are a second line of defence, never the primary check.

## Failure modes
| Failure | Behaviour |
|---|---|
| Request timeout (device, 10 s) | Sync fails with the transport error; operations stay pending; the next sync resubmits. |
| Lost response | Ledger returns stored outcomes on resubmission; no duplicate entries. |
| Server crash mid-push | Transaction rolls back; nothing acknowledged was lost. |
| Duplicate or reordered delivery | Per-client sequence check: replay returns stored outcomes; a gap is refused with 409. |
| Clock skew | Hybrid logical clock; pulling advances the device clock; 24-hour future bound on the ledger. |
| Full disk or database down | 503; nothing acknowledged. |
| Long partition | Outbox bound 5,000 operations; beyond it `submit` fails with an outbox-full error the app shows. |

## Limits
Push at most 500 operations and 1 MiB; pull limit default 500, maximum 1,000; login throttle 10 failures per username per 15 minutes; solver time limit 30 seconds by default.

## Authentication
`POST /v1/auth/login` verifies the Argon2id hash and returns an HS256 token with `sub`, `kind`, `iat`, `exp` (12 hours). The secret comes from `TOKEN_SECRET`. A token's subject is the actor for every operation in a push.

## HTTP API (version 1)
| Method and path | Auth | Purpose |
|---|---|---|
| `POST /v1/auth/login` | none | `{ username, password }` to `{ token, expiresAt, person: { id, kind } }`; 401 `invalid_credentials`; 429 when throttled |
| `POST /v1/ops` | token | push; 400 malformed, 403 device bound to someone else, 409 sequence gap or idempotency mismatch, 413 too large |
| `GET /v1/ops?after=&limit=` | token | pull `{ entries, head }` |
| `GET /v1/state` | token | canonical state |
| `GET /v1/org` | token | organization and people without credentials |
| `POST /v1/schedule/generate` | manager | `{ weekStart }` to a solver result, not applied (Milestone 2) |
| `GET /v1/health` | none | `{ status: "ok" }` |

Process contracts used by the acceptance tests:
- `node server/src/cli.js reset --fixture <file>`: creates the database named in `DATABASE_URL` if missing, drops and re-applies the schema, loads the organization and people (hashing their passwords).
- `node server/src/main.js`: reads configuration from the environment, binds `HOST:PORT` (`PORT=0` picks a free port), writes JSON log lines to stdout including one whose `msg` contains `Server listening at <url>`, and exits on SIGTERM.
- `python -m rota_solver`: problem on stdin, result on stdout, exit 0 for any status, exit 2 with a JSON error on stderr for an invalid problem.

## Solver (Milestone 2)
CP-SAT boolean variable per (shift, eligible person); eligibility filters role, availability and fixed assignments before the model is built. Hard constraints as linear constraints per FR-23; overlap and rest as pairwise exclusions over conflicting shift pairs per person; weekly minutes as a sum per ISO week. Fairness via integer max and min variables over undesirable counts. Reproducible mode: one search worker, `random_seed` from the problem, a deterministic time budget with the wall-clock limit as a backstop. The server runs the solver as a child process with a timeout and kills it on expiry.

## Configuration
One typed configuration object per process, validated at startup. Variables (documented in `docs/environment.md`): `APP_ENV`, `LOG_LEVEL`, `RANDOM_SEED`, `DATABASE_URL` now; `TOKEN_SECRET`, `HOST`, `PORT`, `SOLVER_PYTHON`, `SOLVER_TIME_LIMIT_SECONDS` and `CORS_ORIGINS` are added by the tickets that first read them. Test-only: `TEST_DATABASE_URL`, `ACCEPTANCE_RUN_PENDING`.

## Observability
Structured JSON logs (Fastify's logger) with a request id, client id, operation counts and outcomes per push. Never tokens, passwords, password hashes or names. Metrics for push and pull duration and outcome counts are logged per request in v0.1.

## Testing and CI
- `./verify` runs `npm test`, which runs Node's built-in test runner over the repository.
- Acceptance tests are pending until activated (ADR 0001). Activating Milestone 1 server tests needs a PostgreSQL 16 service container in the CI workflow and `TEST_DATABASE_URL` set there; that is a protected change made with the first server ticket.
- Milestone 2 adds the Python steps (pyproject, OR-Tools pin); Milestone 3 adds the Android emulator job and the web build.

## Decisions
- `docs/adr/0001-acceptance-tests-on-node-test.md`
- `docs/adr/0002-server-sequenced-log-with-confirmed-exclusive-operations.md`
