import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { pythonCommand, runProcess } from "../acceptance/support/processes.js";
import { audit, cafeWeek, greedy, independentBound } from "./cafe-week.js";

async function measure(problem) {
  const start = performance.now();
  const outcome = await runProcess(pythonCommand(), ["-m", "scripts.measure_solver"], {
    input: JSON.stringify(problem),
  });
  const processMs = performance.now() - start;
  assert.equal(outcome.code, 0, outcome.stderr);
  return { ...JSON.parse(outcome.stdout), processMs };
}

function shortage(problem) {
  const shift = problem.shifts.find(s => s.id.endsWith("bar-am") && s.capacity === 2 &&
    !problem.fixed.some(a => a.shiftId === s.id));
  const candidate = problem.people.find(p => p.roles.includes(shift.role) &&
    problem.availability.some(w => w.personId === p.id && w.start <= shift.start && w.end >= shift.end));
  const availability = problem.availability.filter(w =>
    w.personId === candidate.id || w.start > shift.start || w.end < shift.end);
  const covering = availability.filter(w => w.start <= shift.start && w.end >= shift.end);
  assert.equal(new Set(covering.map(w => w.personId)).size, 1);
  return { input: { ...problem, availability }, shiftId: shift.id, capacity: shift.capacity };
}

export async function benchmark() {
  const problem = cafeWeek();
  const start = performance.now();
  const baseline = greedy(problem);
  const greedyMs = performance.now() - start;
  const score = audit(problem, baseline);
  const { result, ...stats } = await measure(problem);
  assert.ok(["optimal", "feasible"].includes(result.status), result.status);
  const checked = audit(problem, result.assignments);
  assert.deepEqual(result.metrics, checked.metrics);
  assert.equal(stats.objective, checked.objective);
  assert.ok(stats.lowerBound <= checked.objective);
  const { input, shiftId, capacity } = shortage(problem);
  const { result: impossible, ...timing } = await measure(input);
  assert.equal(impossible.status, "infeasible");
  assert.deepEqual(impossible.assignments, []);
  return {
    seed: problem.seed, people: problem.people.length, shifts: problem.shifts.length,
    slots: baseline.length, fixed: problem.fixed.length, node: process.version,
    greedy: { ...score, greedyMs, assignments: baseline },
    independent: independentBound(problem),
    optimized: { ...result, ...stats },
    shortage: { shiftId, capacity, available: 1, status: impossible.status, ...timing },
  };
}

if (import.meta.main) console.log(JSON.stringify(await benchmark(), null, 2));
