import type { State } from "./types";

export class SwapShiftUnavailable extends Error {}

export function assignedShifts(state: State, person: unknown) {
  return state.assignments.filter(({ personId, shiftId }) =>
    personId === person && state.shifts[shiftId] && !state.shifts[shiftId].cancelled);
}
