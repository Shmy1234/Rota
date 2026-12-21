# Rota progress

## December 21, 2026

- Issue #41 fixes an intermittent connection reset when Fastify rejects a declared oversized body before the upload finishes. A split 1.1 MB POST reproduced the reset at 96c17cf even though the unchanged fast run passed 213 Node and 5 Jest tests.
- The 1 MiB parser limit and 500-operation limit remain unchanged. The server discards up to 2 MiB after rejection for at most five seconds. Excessive lengths, exhausted budgets and stalls close the connection. Aborts release the timer and listeners.
- Four HTTP regressions passed, including chunked delivery and cancellation. The original malformed and oversized batch case passed on isolated PostgreSQL. All four refusals left the ledger head at zero and the next valid write advanced it to one.

- Issue #38 adds a [reproducible cafe benchmark](docs/cafe-week.md) using the existing optimizer. Greedy scored 26 and CP-SAT reached the independent lower bound of 10. Both filled all 56 slots. CP-SAT also proved a two-person shift with one available worker infeasible.
- The optimizer and fallback now handle neutral and invalid preference marks consistently. The external result schema is unchanged.
- After installing missing local dependencies, the unchanged baseline passed 210 Node tests and 5 Jest tests. The integration runner enables pending acceptance cases. No skips or expected failures were reported.
- Review the benchmark evidence and regression tests before merge. Device testing remains separate.
