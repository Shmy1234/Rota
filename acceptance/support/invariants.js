const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export function hardConstraintViolations(org, state) {
  if (org.timezone !== "UTC") throw new Error("the independent checker supports UTC fixtures only");
  const people = new Map(org.people.map((person) => [person.id, person]));
  const held = new Map();
  const problems = [];
  for (const assignment of state.assignments) {
    const shift = state.shifts[assignment.shiftId];
    const person = people.get(assignment.personId);
    const problem = assignmentProblem(assignment, shift, person);
    if (problem) problems.push(problem);
    else held.set(person.id, [...(held.get(person.id) ?? []), shift]);
  }
  problems.push(...capacityProblems(state));
  for (const [personId, shifts] of held) {
    problems.push(...scheduleProblems(people.get(personId), shifts, org.minRestMinutes));
  }
  return problems;
}

function assignmentProblem({ shiftId, personId }, shift, person) {
  if (!shift) return `${personId} is assigned to unknown shift ${shiftId}`;
  if (!person) return `unknown person ${personId} is assigned to ${shiftId}`;
  if (shift.cancelled) return `${personId} is assigned to cancelled shift ${shiftId}`;
  if (!person.roles.includes(shift.role)) return `${personId} is not qualified for ${shiftId}`;
  return null;
}

function capacityProblems(state) {
  const counts = new Map();
  for (const { shiftId } of state.assignments) counts.set(shiftId, (counts.get(shiftId) ?? 0) + 1);
  return [...counts]
    .filter(([shiftId, count]) => state.shifts[shiftId] && count > state.shifts[shiftId].capacity)
    .map(([shiftId, count]) => `${shiftId} has ${count} people, over its capacity`);
}

export function scheduleProblems(person, shifts, minRestMinutes) {
  const ordered = [...shifts].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const problems = [];
  let latestEnd = -Infinity;
  for (const shift of ordered) {
    const gap = Date.parse(shift.start) - latestEnd;
    if (gap < 0) problems.push(`${person.id} has overlapping shifts at ${shift.start}`);
    else if (gap < minRestMinutes * MINUTE_MS) problems.push(`${person.id} rests too little`);
    latestEnd = Math.max(latestEnd, Date.parse(shift.end));
  }
  return [...problems, ...weeklyProblems(person, ordered)];
}

function weeklyProblems(person, shifts) {
  const minutesByWeek = new Map();
  for (const shift of shifts) {
    const week = weekStart(shift.start);
    const minutes = (Date.parse(shift.end) - Date.parse(shift.start)) / MINUTE_MS;
    minutesByWeek.set(week, (minutesByWeek.get(week) ?? 0) + minutes);
  }
  return [...minutesByWeek]
    .filter(([, minutes]) => minutes > person.maxWeeklyMinutes)
    .map(([week, minutes]) => `${person.id} works ${minutes} minutes in the week of ${week}`);
}

function weekStart(isoInstant) {
  const moment = new Date(isoInstant);
  const midnight = Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth(), moment.getUTCDate());
  const daysSinceMonday = (moment.getUTCDay() + 6) % 7;
  return new Date(midnight - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export function personScheduleFits(person, shifts, minRestMinutes) {
  return scheduleProblems(person, shifts, minRestMinutes).length === 0;
}

export function solutionViolations(problem, result) {
  const shifts = Object.fromEntries(
    problem.shifts.map((shift) => [shift.id, { ...shift, cancelled: false }]),
  );
  const { timezone, minRestMinutes, people } = problem;
  const org = { timezone, minRestMinutes, people };
  return [
    ...hardConstraintViolations(org, { shifts, assignments: result.assignments }),
    ...coverageProblems(problem, result),
    ...availabilityProblems(problem, result),
    ...missingFixedProblems(problem, result),
  ];
}

function coverageProblems(problem, result) {
  return problem.shifts
    .map((shift) => [shift, result.assignments.filter((a) => a.shiftId === shift.id).length])
    .filter(([shift, count]) => count !== shift.capacity)
    .map(([shift, count]) => `${shift.id} has ${count} people, needs exactly ${shift.capacity}`);
}

function availabilityProblems(problem, result) {
  const shifts = new Map(problem.shifts.map((shift) => [shift.id, shift]));
  return result.assignments
    .filter((assignment) => !isFixed(problem, assignment))
    .filter(({ shiftId, personId }) => !isAvailable(problem, personId, shifts.get(shiftId)))
    .map(({ shiftId, personId }) => `${personId} is not available for ${shiftId}`);
}

function isAvailable(problem, personId, shift) {
  if (!shift) return false;
  return problem.availability.some(
    (window) =>
      window.personId === personId &&
      Date.parse(window.start) <= Date.parse(shift.start) &&
      Date.parse(window.end) >= Date.parse(shift.end),
  );
}

function isFixed(problem, assignment) {
  return problem.fixed.some((fixed) => sameAssignment(fixed, assignment));
}

function sameAssignment(a, b) {
  return a.shiftId === b.shiftId && a.personId === b.personId;
}

function missingFixedProblems(problem, result) {
  return problem.fixed
    .filter((fixed) => !result.assignments.some((a) => sameAssignment(a, fixed)))
    .map(({ shiftId, personId }) => `fixed assignment of ${personId} to ${shiftId} is missing`);
}
