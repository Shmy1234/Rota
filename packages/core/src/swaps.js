import { findPerson } from "./people.js";
import { closedReason, isAssigned, sameAssignment } from "./placement.js";
import { firstReason } from "./reasons.js";
import { isQualified, scheduleReason } from "./schedule.js";
import { withAssignment, withChanges, withEntry, withoutAssignments } from "./model.js";

const SCHEDULE_ORDER = ["overlap", "min_rest", "max_hours"];

function movesOf(swap) {
  const moves = [{ shiftId: swap.shiftId, from: swap.fromPersonId, to: swap.toPersonId }];
  if (swap.counterShiftId !== null) {
    moves.push({ shiftId: swap.counterShiftId, from: swap.toPersonId, to: swap.fromPersonId });
  }
  return moves;
}

function exchanged(model, swap) {
  return movesOf(swap).reduce((current, move) => {
    const removed = withoutAssignments(current, (item) =>
      sameAssignment(item, { shiftId: move.shiftId, personId: move.from }));
    return withAssignment(removed, { shiftId: move.shiftId, personId: move.to });
  }, model);
}

function lookup(model, context, entry, actorMay) {
  const swap = model.swaps[entry.payload.swapId];
  if (!findPerson(context.org, entry.actorId)) return { reason: "forbidden" };
  if (!Object.hasOwn(model.swaps, entry.payload.swapId)) return { reason: "not_found" };
  return actorMay(swap, entry.actorId, context.org) ? { swap } : { reason: "forbidden" };
}

function scheduleOutcome(after, org, swap) {
  const reasons = [swap.fromPersonId, swap.toPersonId].map((id) => scheduleReason(after, org, id));
  return SCHEDULE_ORDER.find((reason) => reasons.includes(reason)) ?? null;
}

function heldBy(model, moves, side) {
  return moves.map((move) => ({ shiftId: move.shiftId, personId: move[side] }));
}

function closedMoveReason(model, context, moves) {
  const reasons = moves.map((move) => () => closedReason(model, context, move.shiftId));
  return firstReason(reasons);
}

function acceptReason(model, context, swap) {
  const moves = movesOf(swap);
  const holds = heldBy(model, moves, "from").every((target) => isAssigned(model, target));
  const receiverHolds = heldBy(model, moves, "to").some((target) => isAssigned(model, target));
  const qualified = moves.every((move) => isQualified(context.org, move.to, model.shifts[move.shiftId]));
  return firstReason([
    () => closedMoveReason(model, context, moves),
    () => (receiverHolds ? "already_assigned" : null),
    () => (qualified ? null : "not_qualified"),
    () => (holds ? scheduleOutcome(exchanged(model, swap), context.org, swap) : null),
    () => (holds ? null : "not_assigned"),
    () => (swap.status === "open" ? null : "swap_closed"),
  ]);
}

function setStatus(status) {
  return (model, context, entry) => {
    const swap = model.swaps[entry.payload.swapId];
    return withChanges(model, { swaps: withEntry(model.swaps, entry.payload.swapId, { ...swap, status }) });
  };
}

function applyAccept(model, context, entry) {
  const swap = model.swaps[entry.payload.swapId];
  return setStatus("accepted")(exchanged(model, swap), context, entry);
}

const isCounterparty = (swap, actorId) => swap.toPersonId === actorId;
const mayWithdraw = (swap, actorId, org) =>
  swap.fromPersonId === actorId || findPerson(org, actorId).kind === "manager";

function checkClosing(actorMay) {
  return (model, context, entry) => {
    const found = lookup(model, context, entry, actorMay);
    if (found.reason) return found.reason;
    return found.swap.status === "open" ? null : "swap_closed";
  };
}

function checkAccept(model, context, entry) {
  const found = lookup(model, context, entry, isCounterparty);
  return found.reason ?? acceptReason(model, context, found.swap);
}

export const swapHandlers = {
  accept_swap: { check: checkAccept, apply: applyAccept },
  decline_swap: { check: checkClosing(isCounterparty), apply: setStatus("declined") },
  withdraw_swap: { check: checkClosing(mayWithdraw), apply: setStatus("withdrawn") },
};
