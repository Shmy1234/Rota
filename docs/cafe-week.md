# Scheduling a cafe week

Both schedulers filled **56 slots on 42 shifts** for 25 people. The greedy schedule scored **26** and CP-SAT proved **10** optimal. Lower is better. This is one simulated week selected for complete coverage by both methods. It does not estimate average improvement.

## Reproduce

From the project root with Node 26 and Python 3.11, run the following in Bash. On Windows use `.venv/Scripts/python` in place of `.venv/bin/python`.

```sh
python -m venv .venv
.venv/bin/python -m pip install -r requirements-solver.txt
node --test scripts/solver-preferences.test.js scripts/solver-benchmark.test.js
node scripts/solver-benchmark.js
```

The [recorded run](../results/cafe-week.json) includes both assignment lists, per-person counts, versions and timings. Compare schedules and scores across runs. Timings vary. The ordinary test command discovers both test files. No check or dependency changed.

## Instance and checks

The existing acceptance generator uses seed 3 and January 7-13, 2030 UTC. Each day needs an opener, two morning and two afternoon baristas, two cashier shifts and a closer. Staff have different qualifications, availability and weekly limits of 15, 20 or 25 hours. Minimum rest is 10 hours. The first three planted assignments are confirmed. Neither scheduler receives the remaining planted assignments.

Greedy starts with confirmed work, processes shifts with the fewest spare qualified, available candidates first and assigns staff with the fewest shifts so far. Ties preserve input order. It checks each person's hours and rest and never backtracks. It ignores preferences.

The measurement adapter calls the production optimizer with a single OR-Tools worker and reads the objective and best bound directly from that worker. It requires OR-Tools. The normal CLI result stays deterministic and excludes timings. A test compares it against the instrumented schedule.

The JavaScript acceptance checker imports no solver code. It verifies exact coverage, known staff and shifts, qualifications, full availability except for fixed work, overlap, rest, weekly minutes and fixed assignments. Tests corrupt schedules or constraints to exercise these checks. JavaScript also recomputes every reported metric and the objective from assignments. The audit is specific to UTC fixtures.

| Measured on Windows | Greedy | CP-SAT |
| --- | ---: | ---: |
| Closing shift spread | 2 | 1 |
| Preferred assignments out of 12 | 0 | 3 |
| Avoided shifts assigned out of 14 | 2 | 1 |
| Objective | 26 | 10 |
| Scheduling time in ms | 3.45 | 60.52 |

Greedy time includes candidate selection in Node. CP-SAT time covers the solve only. The complete Python child took 3,052 ms including imports, model construction and JSON I/O. These times have different scopes.

## Independent proof

Seven closing slots among eleven eligible people force a spread of at least one. One fixed assignment is marked avoid. Only three preferences match both qualifications and availability. Even if all three are granted, the score is at least `10 * 1 + 3 * 1 - 3 = 10`. The validated schedule attains that bound, equal to CP-SAT's best bound, with zero absolute gap.

For Tuesday's morning barista shift, remove covering windows for everyone except one qualified person. No assignment is fixed there. Two distinct people are required, so the week is impossible regardless of other shifts. CP-SAT returned infeasible with no assignments in 3.07 ms (4,176 ms including child overhead).
