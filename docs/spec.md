# Rota specification

Status: approved 2026-12-08

Scope: the v0.1 release, from Milestone 1 (sync engine and server confirmation) to Milestone 4 (release). Milestones 1 and 2 are specified in detail. Milestone 3 (app screens) is specified at the level of behaviour; its acceptance tests are written when its detail is approved.

## Problem
A small cafe runs on part-time staff whose availability changes every week. The manager builds next week's rota; staff want to see their shifts, say when they can work, pick up open shifts and swap shifts from their phones, often with poor or no signal. Ordinary offline sync merges concurrent edits silently, so two people can both "get" the last slot of a shift, or one person can end up on two overlapping shifts, and nobody notices until the shift starts. Rota lets everyone keep working offline but never shows a shift as confirmed until the server has checked it against everything else.

## Users and workflow
Demo organization: a cafe with 8 to 25 part-time staff, one manager, and the roles barista, cashier and opener.

1. The manager signs in and creates next week's shifts (role, start, end, how many people, whether the shift is undesirable, such as closing).
2. Staff sign in on their phones and set their availability for each day and their preferences for particular shifts. These edits work offline and merge on reconnect.
3. The manager generates a schedule. The solver fills every shift with qualified, available people within weekly hour limits and rest rules, spreads undesirable shifts fairly and honours preferences where it can. The manager reviews the proposal and publishes it. Publishing is confirmed by the server as one unit.
4. Later, a staff member claims an open slot or accepts a swap while offline. The app shows the action as pending. When the phone reconnects, the server confirms or rejects it and the app shows the result with a reason.
5. Everyone's view converges to the server's schedule after they sync.

## Scope
- **Required core:** operation-log sync engine; server-authoritative confirmation of exclusive actions; canonical schedule in PostgreSQL; CPU schedule generation with OR-Tools; randomized offline-history testing with seeded partitions and virtual clocks; minimal real authentication.
- **First release (v0.1):**
  - Milestone 1: sync engine and server confirmation (this spec's first detailed milestone).
  - Milestone 2: solver and schedule generation and publishing.
  - Milestone 3: Expo app for manager and staff on an Android emulator in CI and a web build.
  - Milestone 4: end-to-end demo on a small fixture from a clean checkout, evaluation report (hypotheses below), README with labelled results and limitations, demo video, `portfolio.json`.
- **Later:** iOS build once the repository is public; manager analytics; demand forecasting; multi-location; payroll; a human scheduling study under consent rules; roster editing in the app; overnight shifts.

## Non-goals
- Confirming conflicting assignments during an offline merge, silently or otherwise.
- Claiming native offline behaviour from the web build or from simulated clients alone; each result is labelled by where it was measured.
- Requiring a phone, a Mac or a paid build service.
- Claiming that managers save time; no comparable study is planned for v0.1.
- More than one organization per deployment.

## Vocabulary
- **Replica:** one device's copy of the schedule plus its local operation log.
- **Ledger:** the server's ordered, append-only log of accepted and confirmed operations and the canonical state folded from it.
- **Operation:** one user intent, recorded once with a client id and a per-client sequence number.
- **Non-exclusive operation:** merges deterministically and is applied on the device at once.
- **Exclusive operation:** could break a schedule invariant if two devices did it concurrently; stays pending until the ledger confirms or rejects it.
- **Confirmed state:** the state folded from the ledger log; a replica's copy of it is what it has pulled.
- **Quiescence:** every replica has pushed all its operations and pulled the ledger head.

## Functional requirements

### Domain
- **FR-1 Organization.** One organization per deployment, loaded from a fixture: time zone, minimum rest between shifts in minutes, the role list, and people. Each person has an id, a name, a kind (manager or staff), the roles they are qualified for, and a maximum of weekly minutes. Weeks start Monday 00:00 in the organization's time zone. Editing the roster is out of scope for v0.1.
- **FR-2 Shifts.** A shift has an id, a role from the role list, a start and end (UTC instants at minute precision, end after start, 30 minutes to 12 hours, both on the same local date), a capacity of 1 to 10 people, and an undesirable flag. Managers create shifts (non-exclusive) and cancel them (exclusive). Cancelling removes the shift's assignments. Shifts are not edited; a change is a cancel plus a create.
- **FR-3 Availability.** A person's availability for a local date is a list of up to 4 sorted, non-overlapping windows inside that date. Setting it replaces the whole day. A date with no record means unavailable for schedule generation. Staff set their own; managers may set anyone's.
- **FR-4 Preferences.** A person may mark a shift `prefer`, `avoid` or `neutral` (which clears the mark), including a cancelled shift. Staff set their own.
- **FR-5 Operation classes.** Non-exclusive: create shift, set availability, set preference, propose swap. Exclusive: cancel shift, claim shift, assign, unassign, accept swap, decline swap, withdraw swap, publish assignments.
- **FR-6 Permissions.** Managers may do everything except act as the counterparty of a swap they are not part of. Staff may set their own availability and preferences, claim open slots for themselves, propose swaps of their own assignments, accept or decline swaps addressed to them and withdraw their own proposals. Anything else is rejected with reason `forbidden`.
- **FR-7 Swaps.** A swap proposal names the proposer's shift, the person it is offered to and, optionally, a shift of theirs to take in return (no return shift means the shift is given away). Statuses: `open`, then exactly one of `accepted`, `declined`, `withdrawn`. Proposing does not check that the proposer still holds the shift; accepting does. Accepting moves both assignments in one step or not at all.

### Sync engine (Milestone 1)
- **FR-8 Local log.** Every operation submitted on a device is written to a durable local log before it affects the view. Client sequence numbers start at 1 and have no gaps. Each operation carries a hybrid logical timestamp (wall-clock milliseconds from the injected clock, a counter, and the client id as tie-break) and the ledger position the device had last pulled. The log and its statuses survive a restart of the replica.
- **FR-9 Local view.** A replica's view has four parts: the confirmed state (pulled from the ledger), the local state (confirmed state plus the device's not-yet-pulled non-exclusive operations), the pending list (its exclusive operations without an outcome) and the rejected list (its operations the ledger rejected, with reasons). An exclusive operation never appears in the confirmed or local state before the ledger confirms it.
- **FR-10 Sync.** Syncing pushes the device's unacknowledged operations in sequence order, in batches of at most 500, records each outcome, then pulls ledger entries after its cursor in pages of at most 500 until it reaches the head. Pulling advances the hybrid clock past every timestamp seen. If the transport fails, sync fails with that same error, nothing recorded is lost, and the next sync continues safely.
- **FR-11 Ledger.** The ledger processes operations one at a time in a single total order, per client in sequence order. Each operation gets exactly one outcome: `accepted` (non-exclusive), `confirmed` (exclusive) or `rejected` with a reason. A non-exclusive operation is rejected only as `forbidden`, `invalid` (including a timestamp more than 24 hours ahead of the ledger clock), `not_found` or `duplicate` (an id already used). Accepted and confirmed operations get the next ledger sequence number and are appended to the log; the outcome is durable before it is returned.
- **FR-12 Merge of non-exclusive edits.** Availability (per person and date) and preference (per person and shift) are registers. The value with the greatest timestamp wins, ordered by wall-clock milliseconds, then counter, then client id (compared as text, code unit by code unit), then client sequence. Shift creation and swap proposals use client-generated unique ids. Merged results therefore do not depend on delivery order.
- **FR-13 Confirmation of exclusive actions.** The ledger checks an exclusive operation against the confirmed state at the moment it processes it, with its own clock, and rejects it with the first matching reason:
  `forbidden`, `invalid`, `not_found`, `shift_cancelled`, `shift_started`, `already_assigned`, `capacity_full`, `not_qualified`, `overlap`, `min_rest`, `max_hours`, `not_assigned`, `swap_closed`.
  For a swap, the checks apply to both people after the exchange. Availability is not checked for claims and manual assignments (see Open questions).
- **FR-14 Idempotency.** Pushing an operation whose client id and sequence number the ledger has already processed returns the stored outcome and changes nothing. The same pair with different content is refused as an idempotency mismatch. A sequence gap is refused and nothing after the gap is processed.
- **FR-15 Convergence.** At quiescence every replica's confirmed state equals the ledger state, its local state equals its confirmed state, and its pending list is empty.
- **FR-16 Causal order.** Operations from one device are processed in the order they were made, so a manager can create a shift offline and assign someone to it in the same session.

### Server (Milestone 1)
- **FR-17 Authentication.** Passwords are stored as Argon2id hashes. Login with username and password returns a signed token (HS256, subject = person id, 12-hour expiry). A wrong password and an unknown user get the same refusal. After 10 failed logins for one username within 15 minutes, further attempts are throttled. Every endpoint except login and health requires a valid, unexpired token.
- **FR-18 Device binding.** A client id belongs to the first person who pushes with it; pushes with that id by anyone else are refused.
- **FR-19 HTTP API (version 1).** Login; push operations; pull ledger entries after a sequence number with a limit (default 500, maximum 1,000; a larger limit is refused) and the current head; read the canonical state; read the organization (no credentials); health. Error responses carry a machine-readable `error` code.
- **FR-20 Limits and validation.** A malformed request body is refused and nothing in it is applied. A push of more than 500 operations or more than 1 MiB is refused as too large.
- **FR-21 Durability and configuration.** Everything acknowledged survives a server restart. The server refuses to start when required configuration is missing or invalid.

### Solver and generation (Milestone 2)
- **FR-22 Solver contract.** The solver is a separate process that reads one problem document and writes one result document (shapes below). Invalid input exits with a distinct error status and writes nothing to the result.
- **FR-23 Hard constraints.** Every non-cancelled shift gets exactly its capacity of people; every assigned person is qualified for the role and has an availability window containing the whole shift; no person has overlapping shifts; consecutive shifts of one person are at least the minimum rest apart; each person's weekly minutes stay within their maximum. Fixed assignments (already confirmed) are kept and are exempt from the availability rule.
- **FR-24 Soft objective.** Minimize `10 x spread + 3 x avoided-but-assigned - 1 x preferred-and-assigned`, where spread is the difference between the largest and smallest number of undesirable shifts held by staff who are eligible for at least one undesirable shift. Weights are a proposal to confirm after measurement (Open questions).
- **FR-25 Result.** Status `optimal`, `feasible`, `infeasible` or `unknown` (time limit reached without a solution); the assignments (including fixed ones, empty unless optimal or feasible); and metrics: spread, undesirable count per person, preferences satisfied and total, avoids violated and total. The same problem and seed give an identical result document.
- **FR-26 Generate and publish.** A manager asks the server to generate a week: the server builds the problem from the canonical state (existing assignments become fixed), runs the solver within a time limit and returns the proposal without applying it. Publishing the proposal is one exclusive operation, checked item by item against the state at the time it is processed; if any item fails, nothing is applied and the reason names the first failing item.

### App (Milestone 3)
- **FR-27 Staff screens.** My shifts, availability editor, open shifts to claim, swap requests (incoming and outgoing).
- **FR-28 Manager screens.** Week grid, create and cancel shifts, generate and publish with a coverage and fairness summary, direct assign and unassign.
- **FR-29 Offline and pending indicators.** Every screen shows whether the device is offline, which actions are pending, and rejected actions with a plain-language reason. Every screen has empty, loading, error and populated states.
- **FR-30 Platforms.** The same app runs on an Android emulator in CI and as a web build; the device store is SQLite.

## Invariants
Each is checked by an acceptance test against the ledger state after every processed batch and against every replica at quiescence.
- **INV-1** No person is confirmed on two overlapping shifts.
- **INV-2** No shift has more confirmed people than its capacity.
- **INV-3** Every confirmed assignment is on a non-cancelled shift, for a person qualified for its role, within that person's weekly maximum and with minimum rest to their other shifts.
- **INV-4** Replaying the same operation logs in any delivery order that keeps each device's order and delivers what a device had seen before its operation gives the same availability and preferences; histories of only non-exclusive operations give the same whole state.
- **INV-5** At quiescence all replicas equal the ledger state (FR-15).
- **INV-6** Every submitted operation ends with exactly one outcome, and resubmission never changes it.
- **INV-7** No acknowledged edit is lost: every accepted or confirmed operation stays in the ledger log, and each register holds the value of its latest accepted write.
- **INV-8** An exclusive action is visible only as pending until confirmed.

## Interfaces (decisions)

Organization given to the ledger (the fixture adds `username` and `password` per person for the server):
```
org: { timezone, minRestMinutes, roles: [string],
       people: [{ id, name, kind: manager | staff, roles: [string], maxWeeklyMinutes }] }
```

Operation as submitted on a device, `{ type, payload }` (payload by type, ids are opaque strings of 1 to 64 characters from `A-Z a-z 0-9 _ -`, instants are `YYYY-MM-DDTHH:MM:00Z`):
```
create_shift        { shiftId, role, start, end, capacity, undesirable }
cancel_shift        { shiftId }
set_availability    { personId, date, windows: [{ start, end }] }
set_preference      { personId, shiftId, preference: prefer | avoid | neutral }
claim_shift         { shiftId, personId }
assign | unassign   { shiftId, personId }
propose_swap        { swapId, shiftId, toPersonId, counterShiftId | null }
accept_swap | decline_swap | withdraw_swap   { swapId }
publish_assignments { assignments: [{ shiftId, personId }] }
```

State (identical shape from the ledger and from a replica's confirmed and local parts):
```
shifts:       { [shiftId]: { role, start, end, capacity, undesirable, cancelled } }
assignments:  [{ shiftId, personId }]                  sorted by shiftId, then personId
availability: { [personId]: { [date]: [{ start, end }] } }
preferences:  { [personId]: { [shiftId]: prefer | avoid } }
swaps:        { [swapId]: { fromPersonId, shiftId, toPersonId, counterShiftId, status } }
```

Sync engine module (`@rota/sync`), all methods asynchronous except `view`:
```
createLedger({ org, store, clock })            -> ledger
  ledger.submit(actorId, clientId, ops)        -> [{ clientSeq, outcome, seq?, reason? }]
  ledger.read(afterSeq, limit)                 -> { entries, head }
  ledger.state()                               -> State
createReplica({ clientId, actorId, store, clock }) -> replica
  replica.submit({ type, payload })            -> { clientSeq }
  replica.view()                               -> { confirmed, local, pending, rejected }
      pending:  [{ clientSeq, type, payload }]   rejected: [{ clientSeq, type, payload, reason }]
  replica.status(clientSeq)                    -> { status: pending | accepted | confirmed | rejected, seq?, reason? }
  replica.sync(transport)                      -> { pushed, pulled }
memoryLedgerStore(), memoryReplicaStore()
directTransport(ledger, actorId), httpTransport({ baseUrl, token, fetch })
transport: push(clientId, ops) -> results;  pull(afterSeq, limit) -> { entries, head }
clock: now() -> epoch milliseconds
```
A ledger entry is `{ seq, clientId, clientSeq, actorId, hlc: { wallMs, counter }, type, payload }`.

Solver problem and result documents (version 1):
```
problem: { version, seed, timeLimitSeconds, timezone, minRestMinutes,
           people: [{ id, roles, maxWeeklyMinutes }],
           shifts: [{ id, role, start, end, capacity, undesirable }],
           availability: [{ personId, start, end }],
           preferences: [{ personId, shiftId, preference }],
           fixed: [{ shiftId, personId }] }
result:  { version, status, assignments: [{ shiftId, personId }],
           metrics: { undesirableSpread, undesirableCounts, preferSatisfied, preferTotal,
                      avoidViolated, avoidTotal } }
```

## Nonfunctional requirements and resource envelope
- **NFR-1 Envelope.** PostgreSQL, the server and a solver run fit together in 2 vCPU, 4 GB RAM and 10 GB disk, CPU only. No paid service is required; the hosted demo uses free tiers.
- **NFR-2 Engine suite.** 200 seeded offline histories run in under 60 seconds on 2 vCPU (measured in CI).
- **NFR-3 Server.** On the CI runner with a local PostgreSQL: a 100-operation push and a 1,000-entry pull each have p95 latency under 250 ms; server resident memory stays under 300 MB. Measured by a benchmark smoke job, reported with the runner named, not an acceptance gate.
- **NFR-4 Solver.** A 25-person, one-week cafe problem solves to `optimal` or `feasible` within 30 seconds wall time and 1 GB of memory, in the reproducible single-worker mode.
- **NFR-5 Offline.** With no network, the app reads the schedule and records any operation; the local outbox holds at least 5,000 operations.
- **NFR-6 Security.** Argon2id with memory 19 MiB, 2 iterations, parallelism 1; token secret of at least 32 bytes from the environment; parameterized SQL only; tokens, passwords and personal data never logged; the web build is served from an allow-listed origin.
- **NFR-7 Determinism.** Every random source derives from `RANDOM_SEED`; clocks are injected; the same seed replays the same simulated history and the same ledger log byte for byte.
- **NFR-8 Accessibility (Milestone 3).** WCAG 2.2 AA on both themes, checked in `./verify --full`.
- **NFR-9 Platforms.** Node.js 26 LTS, Python 3.11, PostgreSQL 16, Android emulator in CI, web build.

## Success criteria
Milestone 1, sync engine, randomized histories (`acceptance/sync-engine.test.js`):
| Criterion | Test |
|---|---|
| FR-15, INV-5, INV-6: 200 randomized offline histories converge | `replicas converge to the ledger after randomized offline histories` |
| INV-1..3: confirmed state never violates hard constraints | `the ledger never confirms a state that breaks a hard constraint` |
| FR-12, INV-4: delivery order does not change merged edits | `non-exclusive edits merge identically in every delivery order` |
| INV-7: no lost acknowledged edits | `every acknowledged edit survives unless a later edit overwrote it` |
| NFR-7: replay from seed | `the same seed reproduces the same ledger log` |

Milestone 1, sync engine, scenarios (`acceptance/sync-scenarios.test.js`):
| Criterion | Test |
|---|---|
| FR-9, INV-8: offline exclusive action stays pending | `an offline claim stays pending until the ledger confirms it` |
| FR-13: concurrent claims for the last slot | `two offline claims for the last slot confirm exactly one` |
| FR-14, INV-6: lost response then resubmission | `resubmitting after a lost response changes nothing` |
| FR-8: local log survives restart | `pending operations survive a replica restart` |
| FR-10, FR-12: causality beats clock skew | `a causally later edit wins despite clock skew` |
| FR-7: swap atomicity under a race | `a swap is accepted atomically or not at all` |
| FR-13: started shifts are closed | `an exclusive action on a started shift is rejected` |
| FR-13: each rule has its own reason | `each broken rule is rejected with its own reason` |
| FR-16: same-device causal order | `operations from one device are processed in the order made` |

Milestone 1, server (`acceptance/server-api.test.js`):
| Criterion | Test |
|---|---|
| FR-17: login and expiry | `login issues an expiring token and refuses a wrong password` |
| FR-17: protected endpoints | `requests without a valid token are refused` |
| FR-17: throttling | `repeated failed logins are throttled` |
| FR-6, FR-18: permissions and device binding | `staff cannot act for another person or reuse their device id` |
| FR-13 over HTTP: concurrent claims | `concurrent claims for the last slot confirm exactly one` |
| FR-14 over HTTP | `a resubmitted batch returns the original results` |
| FR-19: pull paging | `pull pages through the log in order` |
| FR-20 | `malformed or oversized batches are refused without effect` |
| FR-15, INV-1..3 end to end | `offline histories over HTTP converge without double booking` |
| FR-21: durability | `acknowledged operations survive a server restart` |
| FR-21: configuration | `the server refuses to start without required configuration` |

Milestone 2 (`acceptance/schedule-generation.test.js`):
| Criterion | Test |
|---|---|
| FR-23 | `generated schedules satisfy every hard constraint` |
| FR-23: fixed assignments | `fixed assignments are kept` |
| FR-25: infeasible input | `impossible coverage is reported as infeasible` |
| FR-24: fairness | `undesirable shifts are spread evenly when possible` |
| FR-24: preferences | `preferences are honoured when they cost nothing` |
| FR-25: determinism | `the same problem and seed give the same result` |
| FR-22 | `invalid problems are refused` |
| NFR-4 | `a 25-person week solves within 30 seconds` |
| FR-26 | `a generated week publishes as one confirmed unit` |
| FR-26: all or nothing | `a stale proposal is rejected without partial effect` |

Milestone 3 acceptance tests (app screens on the web build and the Android emulator) are added with the Milestone 3 detail, for separate approval.

## Research hypotheses and evaluation protocol (Milestone 4)
- **H1, sync safety (simulated).** With server-confirmed exclusive actions, 1,000 seeded offline histories end with zero confirmed hard-constraint violations, zero lost acknowledged edits and full convergence. Baseline: the same histories with claims, assignments and swaps merged as ordinary last-writer-wins edits. Metrics: convergence rate, violations per history, lost acknowledged edits, sync rounds from submit to outcome. Seeds 1 to 1,000 offset by `RANDOM_SEED`.
- **H2, fair generation (measured).** On 20 generated cafe weeks with a known feasible solution, the solver matches a greedy baseline (shifts in time order to the least-loaded eligible person) on hard constraints and has a lower undesirable spread and more preferences satisfied. Metrics: spread, preferences satisfied and avoided, solve time distribution, on a named runner.
- Results are labelled simulated (H1) or measured with the runner named (H2). No claim about real devices without a device run.

## Testing decisions
- **Seams (approved by the owner 2026-12-08):** the sync engine's public module (replicas, ledger, in-memory stores, direct transport); the real server process over HTTP with a real PostgreSQL database; the solver as a process with JSON in and JSON out. App-screen seams are chosen with Milestone 3.
- **Good tests here** drive only those public seams; generate offline histories from a seeded generator with partitions, lost responses and skewed virtual clocks; check invariants with an independent checker written in the tests, never with the engine's own validation; and build solver problems with a planted feasible solution so that feasibility is known without trusting the solver.
- **Pending marker:** the acceptance tests are written now and marked as expected failures (strict: a pending test that passes fails the run). The owner removes the marker for a milestone when its implementation lands. Implementers run them for real with `ACCEPTANCE_RUN_PENDING=1`.
- **Implementer tests** (unit, property, integration, contract tests per store adapter) live outside `acceptance/`.
- **Checks on the tests themselves (at authoring time, not committed):** the 14 engine tests passed against a throwaway in-memory prototype written to this spec, and each of six deliberately broken variants (no capacity check, arrival-order registers, no deduplication, exclusive actions shown as local, no overlap check, no clock advance on pull) failed at least one of them. The planted solver problems were checked against the independent checker for 900 generated problems. The server and solver tests could not be exercised this way and are checked when their milestones start.
- **Prior art:** last-writer-wins registers and hybrid logical clocks (Kulkarni et al., 2014); server-ordered operation logs; reservation-style escrow for exclusive resources; CP-SAT for shift scheduling (OR-Tools examples).

## Open questions (with recommendations)
1. Should claims and manual assignments also require availability? Recommendation: no for v0.1; the app warns when the person has not marked themselves available.
2. When full coverage is impossible, should generation return a partial schedule that leaves open slots to claim? Recommendation: keep coverage hard in v0.1 (status `infeasible`); add a partial mode after v0.1.
3. Do swaps need manager approval? Recommendation: no for v0.1; the server's checks are the safeguard, and the manager sees all swaps.
4. Fairness weights 10 / 3 / 1: confirm after the Milestone 2 measurements.
5. Hosting of the sync service demo (Codespaces versus a free host) and the Android emulator route in CI: decided in Milestone 3 and 4 tickets.
6. Can staff drop a shift themselves? Recommendation: not in v0.1; they offer it as a swap with no return shift, or the manager unassigns.
