import { isManager, findPerson } from "./people.js";
import {
  closedReason, isAssigned, notFoundReason, placementReason, sameAssignment,
} from "./placement.js";
import { publishHandler } from "./publish.js";
import { accepted, firstReason, rejected } from "./reasons.js";
import { swapHandlers } from "./swaps.js";
import { withAssignment, withChanges, withEntry, withoutAssignments } from "./model.js";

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

export const exclusiveHandlers = {
  claim_shift: { check: checkClaim, apply: applyPlacement },
  assign: { check: checkAssign, apply: applyPlacement },
  unassign: { check: checkUnassign, apply: applyUnassign },
  cancel_shift: { check: checkCancel, apply: applyCancel },
  ...swapHandlers,
  publish_assignments: publishHandler,
};

export function applyExclusive(model, context, entry) {
  const handler = exclusiveHandlers[entry.type];
  if (!handler) throw new TypeError(`not an exclusive operation: ${entry.type}`);
  const verdict = handler.check(model, context, entry);
  if (verdict === null) return accepted(handler.apply(model, context, entry));
  return rejected(verdict);
}
