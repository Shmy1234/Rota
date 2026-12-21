# Rota progress

## December 21, 2026

- Issue #38 adds a [reproducible cafe benchmark](docs/cafe-week.md) using the existing optimizer. Greedy scored 26 and CP-SAT reached the independent lower bound of 10. Both filled all 56 slots. CP-SAT also proved a two-person shift with one available worker infeasible.
- The optimizer and fallback now handle neutral and invalid preference marks consistently. The external result schema is unchanged.
- After installing missing local dependencies, the unchanged baseline passed 210 Node tests and 5 Jest tests. The integration runner enables pending acceptance cases. No skips or expected failures were reported.
- Review the benchmark evidence and regression tests before merge. Device testing remains separate.
