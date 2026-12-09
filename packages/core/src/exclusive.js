import { isManager, findPerson } from "./people.js";
import { accepted, firstReason, rejected } from "./reasons.js";
import { isQualified, scheduleReason } from "./schedule.js";
import { withAssignment, withChanges, withEntry, withoutAssignments } from "./model.js";

const hasShift = (model, shiftId) => Object.hasOwn(model.shifts, shiftId);
const sameAssignment = (a, b) => a.shiftId === b.shiftId && a.personId === b.personId;
const isAssigned = (model, target) => model.assignments.some((item) => sameAssignment(item, target));

function closedReason(model, context, shiftId) {
  const shift = model.shifts[shiftId];
  if (shift.cancelled) return "shift_cancelled";
  return Date.parse(shift.start) <= context.nowMs ? "shift_started" : null;
}

function notFoundReason(model, context, { shiftId, personId }) {
  const unknownPerson = personId !== undefined && !findPerson(context.org, personId);
  return hasShift(model, shiftId) && !unknownPerson ? null : "not_found";
}

function placementReason(model, context, target) {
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

function checkClaim(model, context, entry) {
  const { payload, actorId } = entry;
  const mayClaim = actorId === payload.personId || isManager(context.org, actorId);
  const known = findPerson(context.org, actorId) !== undefined;
  return firstReason([
    () => (known && mayClaim ? null : "forbidden"),
    () => placementReason(model, context, payload),
  ]);
}

function checkAssign(model, context, entry) {
  return firstReason([
    () => (isManager(context.org, entry.actorId) ? null : "forbidden"),
    () => placementReason(model, context, entry.payload),
  ]);
}

function checkUnassign(model, context, entry) {
  const { payload } = entry;
  return firstReason([
    () => (isManager(context.org, entry.actorId) ? null : "forbidden"),
    () => notFoundReason(model, context, payload),
    () => closedReason(model, context, payload.shiftId),
    () => (isAssigned(model, payload) ? null : "not_assigned"),
  ]);
}

function checkCancel(model, context, entry) {
  const { payload } = entry;
  return firstReason([
    () => (isManager(context.org, entry.actorId) ? null : "forbidden"),
    () => notFoundReason(model, context, payload),
    () => closedReason(model, context, payload.shiftId),
  ]);
}

const applyPlacement = (model, context, entry) =>
  withAssignment(model, { shiftId: entry.payload.shiftId, personId: entry.payload.personId });

const applyUnassign = (model, context, entry) =>
  withoutAssignments(model, (item) => sameAssignment(item, entry.payload));

function applyCancel(model, context, entry) {
  const { shiftId } = entry.payload;
  const cleared = withoutAssignments(model, (item) => item.shiftId === shiftId);
  const shifts = withEntry(model.shifts, shiftId, { ...model.shifts[shiftId], cancelled: true });
  return withChanges(cleared, { shifts });
}

const HANDLERS = {
  claim_shift: { check: checkClaim, apply: applyPlacement },
  assign: { check: checkAssign, apply: applyPlacement },
  unassign: { check: checkUnassign, apply: applyUnassign },
  cancel_shift: { check: checkCancel, apply: applyCancel },
};

export function applyExclusive(model, context, entry) {
  const handler = HANDLERS[entry.type];
  if (!handler) throw new TypeError(`not an exclusive operation: ${entry.type}`);
  const reason = handler.check(model, context, entry);
  return reason ? rejected(reason) : accepted(handler.apply(model, context, entry));
}
