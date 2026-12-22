import assert from "node:assert/strict";
import { WEEK_DATES } from "../acceptance/support/fixture.js";
import { personScheduleFits, solutionViolations } from "../acceptance/support/invariants.js";
import { plantedProblem } from "../acceptance/support/problems.js";

export function cafeWeek() {
  const { problem, planted } = plantedProblem(3, { peopleCount: 25, dates: WEEK_DATES });
  problem.fixed = planted.slice(0, 3);
  return problem;
}

function eligible(problem, person, shift) {
  return person.roles.includes(shift.role) && problem.availability.some(window =>
    window.personId === person.id && window.start <= shift.start && window.end >= shift.end);
}

export function greedy(problem) {
  const assignments = [...problem.fixed];
  const shifts = new Map(problem.shifts.map(s => [s.id, s]));
  const held = new Map(problem.people.map(p => [p.id, []]));
  for (const a of assignments) held.get(a.personId).push(shifts.get(a.shiftId));
  const choices = problem.shifts.map(shift => ({
    shift, candidates: problem.people.filter(p => eligible(problem, p, shift)),
  }));
  choices.sort((a, b) => a.candidates.length - a.shift.capacity - (b.candidates.length - b.shift.capacity));
  for (const { shift, candidates } of choices) {
    let filled = assignments.filter(a => a.shiftId === shift.id).length;
    candidates.sort((a, b) => held.get(a.id).length - held.get(b.id).length);
    for (const person of candidates) {
      if (filled === shift.capacity) break;
      const work = held.get(person.id);
      if (!personScheduleFits(person, [...work, shift], problem.minRestMinutes)) continue;
      work.push(shift);
      assignments.push({ personId: person.id, shiftId: shift.id });
      filled++;
    }
    if (filled !== shift.capacity) throw new Error("Greedy coverage failed at " + shift.id);
  }
  return assignments;
}

function matches(assignments, shiftId, personId) {
  return assignments.some(a => a.shiftId === shiftId && a.personId === personId);
}

export function audit(problem, assignments) {
  assert.deepEqual(solutionViolations(problem, { assignments }), []);
  const late = problem.shifts.filter(s => s.undesirable);
  const counts = {};
  const eligibleCounts = [];
  for (const person of problem.people) {
    const count = late.filter(s => matches(assignments, s.id, person.id)).length;
    counts[person.id] = count;
    if (late.some(s => eligible(problem, person, s) || matches(problem.fixed, s.id, person.id))) {
      eligibleCounts.push(count);
    }
  }
  const spread = eligibleCounts.length ? Math.max(...eligibleCounts) - Math.min(...eligibleCounts) : 0;
  const prefer = problem.preferences.filter(p => p.preference === "prefer");
  const avoid = problem.preferences.filter(p => p.preference === "avoid");
  const assigned = p => matches(assignments, p.shiftId, p.personId);
  const metrics = {
    undesirableSpread: spread, undesirableCounts: counts,
    preferSatisfied: prefer.filter(assigned).length, preferTotal: prefer.length,
    avoidViolated: avoid.filter(assigned).length, avoidTotal: avoid.length,
  };
  return { metrics, objective: 10 * spread + 3 * metrics.avoidViolated - metrics.preferSatisfied };
}

export function independentBound(problem) {
  const late = problem.shifts.filter(s => s.undesirable);
  const slots = late.reduce((sum, s) => sum + s.capacity, 0);
  const candidates = problem.people.filter(person =>
    late.some(s => eligible(problem, person, s) || matches(problem.fixed, s.id, person.id)));
  const minSpread = slots % candidates.length === 0 ? 0 : 1;
  const forcedAvoids = problem.preferences.filter(p =>
    p.preference === "avoid" && matches(problem.fixed, p.shiftId, p.personId)).length;
  const possiblePrefers = problem.preferences.filter(p => {
    if (p.preference !== "prefer") return false;
    const person = problem.people.find(row => row.id === p.personId);
    const shift = problem.shifts.find(row => row.id === p.shiftId);
    return eligible(problem, person, shift) || matches(problem.fixed, shift.id, person.id);
  }).length;
  return {
    slots, candidates: candidates.length, minSpread, forcedAvoids, possiblePrefers,
    lowerBound: 10 * minSpread + 3 * forcedAvoids - possiblePrefers,
  };
}
