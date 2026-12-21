import assert from "node:assert/strict";
import { test } from "node:test";
import { pythonCommand, runProcess } from "../acceptance/support/processes.js";
import { audit, cafeWeek, greedy } from "./cafe-week.js";
import { benchmark } from "./solver-benchmark.js";

test("a complete greedy week is checked independently of solver metrics", () => {
  const problem = cafeWeek();
  const assignments = greedy(problem);
  assert.equal(problem.shifts.length, 42);
  assert.equal(assignments.length, 56);
  assert.equal(audit(problem, assignments).metrics.undesirableSpread, 2);
  assert.throws(() => audit(problem, assignments.slice(1)), /needs exactly/);
  const duplicate = structuredClone(assignments);
  duplicate[2] = duplicate[1];
  assert.throws(() => audit(problem, duplicate), /overlapping/);
  const noWindows = { ...problem, availability: [] };
  assert.throws(() => audit(noWindows, assignments), /not available/);
  const tooShort = structuredClone(problem);
  tooShort.people.forEach(person => { person.maxWeeklyMinutes = 60; });
  assert.throws(() => audit(tooShort, assignments), /works .* minutes/);
  assert.throws(() => audit({ ...problem, minRestMinutes: 10080 }, assignments), /rests too little/);
  const unqualified = structuredClone(problem);
  unqualified.people[0].roles = [];
  assert.throws(() => audit(unqualified, assignments), /not qualified/);
  const fixed = [{ ...assignments[0], personId: "q99" }];
  assert.throws(() => audit({ ...problem, fixed }, assignments), /is missing/);
});

test("single-worker CP-SAT proves the cafe optimum and rejects a staff shortage", async () => {
  const report = await benchmark();
  assert.equal(report.independent.lowerBound, 10);
  assert.equal(report.optimized.objective, report.independent.lowerBound);
  assert.equal(report.optimized.workers, 1);
  assert.equal(report.optimized.status, "optimal");
  assert.equal(report.optimized.lowerBound, report.optimized.objective);
  assert.ok(report.optimized.objective < report.greedy.objective);
  assert.equal(report.shortage.status, "infeasible");
  const replay = await runProcess(pythonCommand(), ["-m", "rota_solver"], {
    input: JSON.stringify(cafeWeek()),
  });
  assert.equal(replay.code, 0, replay.stderr);
  const { version, status, assignments, metrics } = report.optimized;
  assert.deepEqual(JSON.parse(replay.stdout), { version, status, assignments, metrics });
});
