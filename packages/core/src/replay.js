import { exclusiveHandlers } from "./exclusive.js";
import { nonExclusiveHandlers } from "./nonexclusive.js";

export function replayEntry(model, org, entry) {
  const nonExclusive = nonExclusiveHandlers[entry.type];
  if (nonExclusive) return nonExclusive.apply(model, org, entry);
  return exclusiveHandlers[entry.type].apply(model, { org }, entry);
}
