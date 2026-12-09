import { findPerson } from "./people.js";
import { firstReason } from "./reasons.js";
import { isQualified, scheduleReason } from "./schedule.js";
import { withAssignment } from "./model.js";

export const sameAssignment = (a, b) => a.shiftId === b.shiftId && a.personId === b.personId;
export const isAssigned = (model, target) =>
  model.assignments.some((item) => sameAssignment(item, target));
const hasShift = (model, shiftId) => Object.hasOwn(model.shifts, shiftId);

export function closedReason(model, context, shiftId) {
  const shift = model.shifts[shiftId];
  if (shift.cancelled) return "shift_cancelled";
  return Date.parse(shift.start) <= context.nowMs ? "shift_started" : null;
}

export function notFoundReason(model, context, { shiftId, personId }) {
  const unknownPerson = personId !== undefined && !findPerson(context.org, personId);
  return hasShift(model, shiftId) && !unknownPerson ? null : "not_found";
}

export function placementReason(model, context, target) {
  const shift = model.shifts[target.shiftId];
  const count = model.assignments.filter((item) => item.shiftId === target.shiftId).length;
  return firstReason([
    () => notFoundReason(model, context, target),
    () => closedReason(model, context, target.shiftId),
    () => (isAssigned(model, target) ? "already_assigned" : null),
    () => (count >= shift.capacity ? "capacity_full" : null),
    () => (isQualified(context.org, target.personId, shift) ? null : "not_qualified"),
    () => scheduleReason(withAssignment(model, target), context.org, target.personId),
  ]);
}
