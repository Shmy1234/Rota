# 0001: Acceptance tests on Node's built-in test runner, pending as strict expected failures

- Status: accepted
- Date: 2026-12-08

## Context
The acceptance tests are written before any implementation and must run in `./verify` as pending until the owner activates them. The guard rejects skipped tests (`test.skip`, `test.todo`, `@pytest.mark.xfail` and similar), so a pending test has to run and fail, and must fail the run if it starts passing before activation, as Axiom does with strict xfail. The seams are a JavaScript module, an HTTP server and a solver process. The JavaScript standard names Vitest as the test runner.

## Decision
Write all acceptance tests in JavaScript on `node:test` (Node.js 26 LTS). Pending tests carry the runner's `expectFailure` option, which reports a failing test as expected and a passing test as a failure. Implementations are imported or started inside each test, so a missing implementation is an ordinary failure rather than a load error. `ACCEPTANCE_RUN_PENDING=1` drops the marker so implementers can run the tests for real. The owner activates a milestone by removing its marker in a protected-change PR.

## Alternatives rejected
- Vitest with `test.fails`: also strict, but adds a dependency tree before any code exists; implementers may still use Vitest for their own tests.
- pytest for everything: needs a Node harness to reach the sync engine, which the tests would then depend on.

## Consequences
Zero test dependencies for the acceptance suite; the CI Node version must stay at 26 or later. Two runners may exist later (this one and Jest for Expo screens).

## Enforcement
`acceptance/support/pending.js` is the only place the marker is built; the guard's test-count check prevents deleting tests.
