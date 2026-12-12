# Rota: context
## Delivery contract
- Web + React Native. Open directly in the working tool. No marketing homepage.
- Release scenario: Reconcile offline swaps with conflicting approvals, one authoritative winner and durable recovery.
- Use this repository's own ignored .env. Keep the CPU fixture runnable without paid services.
- Verify failure handling, clean install, packaging and online CPU execution. Record commands and gaps in PROGRESS.md.
## Purpose
Small businesses and campus organizations need fair schedules despite unreliable connectivity and concurrent edits. Rota supports offline workforce planning while requiring server coordination before globally exclusive assignments become confirmed.
## Required release
- JavaScript/React Native workforce scheduling with simulated offline clients.
- Append-only operation logs and conflict resolution.
- Server-authoritative exclusive confirmations.
- CPU constraint optimization for workforce schedules.
## Optional extensions
- Optional: online native builds and simulator checks where supported.
- Optional: a human scheduling study with appropriate consent and research rules.
- Optional: manager analytics, demand forecasting and multi-location scheduling.
- Optional: payroll integration and consent-based automated reassignment.
## Out of scope
- Silently creating conflicting confirmed assignments during offline merges.
- Claiming native offline behavior from browser previews or simulated clients alone.
- Mandatory phones, a Mac or paid mobile build services.
- Claiming manager time savings without a comparable study.
## Stack
- JavaScript and React Native for the workforce application.
- Node.js for authoritative synchronization and scheduling services.
- SQLite for local operations; PostgreSQL/SQL for the canonical schedule.
- Python and OR-Tools for CPU constraint optimization.
- Candidate: Expo for application development; Fastify for server endpoints.
- Optional technology: React for a manager dashboard.
## Engineering constraints
- Online-first development and validation must support the product's offline-first behavior.
- Provide online CPU installation, tests, benchmarks, packaging and a platform-neutral demo.
- Start with the unverified planning envelope of 2 vCPUs, 4 GB RAM and 10 GB storage.
- Use GitHub Actions for builds, tests, benchmark smoke tests and release packaging.
- Seed concurrent histories, network partitions and virtual clocks; test real service processes.
- Preserve causal dependencies, idempotency and exclusive server confirmations.
- Use synthetic workforce fixtures; require no mandatory incremental spend.
## Evidence rules
- Separate simulated offline clients, browser behavior, native simulator results and device results.
- Report lost acknowledged edits, convergence and confirmed scheduling violations.
- Measure fairness and preference satisfaction under documented constraints.
- Label human-study findings separately from generated workload measurements.
- Existing implementation. Verify from a clean install before any release claim.
## Key risks
- The online mobile build and simulator route is not verified.
- Merge convergence alone does not preserve exclusive scheduling constraints.
## Open questions for the owner
- Which online mobile build/simulator route and platform-neutral fallback should be verified?
- Which availability, coverage and fairness constraints define the initial scheduling workflow?
- Which permitted PostgreSQL and CPU runner route supports the complete release?
## Release status (2026-12-12)
- Ledger durability: fsynced single-line journal commits with torn-tail recovery, or SQLite store (`DATA_FILE=*.sqlite`). Offline swap conflicts resolve to one confirmed winner (tested in ledger and mobile companion).
- React Native app (Expo SDK 58) with sign-in, schedule and swap flows bundles for Android and iOS; no native run yet.
- PostgreSQL ledger (`LEDGER_STORE=postgres`) with advisory-lock serialization, tested on a temporary local PG 18 cluster. Mobile tokens in SecureStore with expiry handling; screen states tested in jest-expo.
- Next gate: emulator run with offline swap scenario (no SDK installed), then OR-Tools solver. Audit: `docs/upstream-audit.md`.
