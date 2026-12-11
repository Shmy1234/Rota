import { isManager } from "./people.js";
import { isAssigned, placementReason } from "./placement.js";
import { withAssignment } from "./model.js";

function firstFailure(model, context, assignments) {
  let working = model;
  for (const [index, item] of assignments.entries()) {
    if (isAssigned(working, item)) continue;
    const reason = placementReason(working, context, item);
    if (reason) return { reason, item: index };
    working = withAssignment(working, item);
  }
  return null;
}

function check(model, context, entry) {
  if (!isManager(context.org, entry.actorId)) return "forbidden";
  return firstFailure(model, context, entry.payload.assignments);
}

function apply(model, context, entry) {
  return entry.payload.assignments
    .filter((item) => !isAssigned(model, item))
    .reduce((working, item) => withAssignment(working, item), model);
}

export const publishHandler = { check, apply };
