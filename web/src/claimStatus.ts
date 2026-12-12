import { applyExclusive } from "@rota/core";
import type { Org, Person, Queued, State } from "./types";

export function claimStatus(state: State, org: Org, me: Person, shiftId: string, pending: Queued[], nowMs: number) {
  if (me.kind !== "staff" || pending.some(({ type, payload }) =>
    (type === "claim_shift" || type === "assign") && payload.shiftId === shiftId && payload.personId === me.id
  )) return "blocked";
  const result = applyExclusive(state, { org, nowMs }, {
    type: "claim_shift", actorId: me.id, payload: { shiftId, personId: me.id },
  });
  if (!result.ok) return result.reason === "capacity_full" ? "full" : "blocked";
  return markedAvailable(state, me, shiftId) ? "available" : "unmarked";
}

export function markedAvailable(state: State, me: Person, shiftId: string) {
  const shift = state.shifts[shiftId];
  const windows = state.availability[me.id]?.[shift.start.slice(0, 10)] ?? [];
  return windows.some((w) => Date.parse(w.start) <= Date.parse(shift.start) && Date.parse(w.end) >= Date.parse(shift.end));
}
