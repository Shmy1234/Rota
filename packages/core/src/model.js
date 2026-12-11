import { deepFreeze } from "./fields.js";

export function emptyModel() {
  return deepFreeze({
    shifts: {},
    assignments: [],
    availability: {},
    preferences: {},
    swaps: {},
    stamps: { availability: {}, preferences: {} },
  });
}

export function toState(model) {
  const { shifts, assignments, availability, preferences, swaps } = model;
  return { shifts, assignments, availability, preferences, swaps };
}

export function stampOf(entry) {
  return { hlc: entry.hlc, clientId: entry.clientId, clientSeq: entry.clientSeq };
}

export function withEntry(record, key, value) {
  return Object.freeze({ ...record, [key]: deepFreeze(structuredClone(value)) });
}

export function withoutEntry(record, key) {
  const { [key]: removed, ...rest } = record;
  return Object.freeze(rest);
}

export function withChanges(model, changes) {
  return Object.freeze({ ...model, ...changes });
}

function byShiftThenPerson(a, b) {
  if (a.shiftId !== b.shiftId) return a.shiftId < b.shiftId ? -1 : 1;
  if (a.personId !== b.personId) return a.personId < b.personId ? -1 : 1;
  return 0;
}

export function withAssignment(model, assignment) {
  const assignments = [...model.assignments, assignment].sort(byShiftThenPerson);
  return withChanges(model, { assignments: deepFreeze(assignments.map((item) => ({ ...item }))) });
}

export function withoutAssignments(model, matches) {
  const assignments = model.assignments.filter((assignment) => !matches(assignment));
  return withChanges(model, { assignments: Object.freeze(assignments) });
}
