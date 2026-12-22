import type { State } from "./types";

export class ReturnUnavailable extends Error {}

export function returnShifts(state: State, recipient: unknown) {
  return state.assignments.filter(({ personId, shiftId }) =>
    personId === recipient && state.shifts[shiftId] && !state.shifts[shiftId].cancelled);
}
