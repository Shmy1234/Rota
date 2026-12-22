import type { Org, Shift, State } from "./types";

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAY_MS = 86_400_000;

export const instantMs = (instant: string): number => Date.parse(instant);
export const dateOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const timeOf = (instant: string): string => instant.slice(11, 16);
export const dayName = (ms: number): string => DAY[(new Date(ms).getUTCDay() + 6) % 7];
export const dayLabel = (ms: number): string => `${dayName(ms)} ${new Date(ms).getUTCDate()} ${MONTH[new Date(ms).getUTCMonth()]}`;

export function mondayOf(ms: number): number {
  const day = new Date(ms);
  day.setUTCHours(0, 0, 0, 0);
  return day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS;
}

export const shiftMinutes = (shift: Shift): number => (instantMs(shift.end) - instantMs(shift.start)) / 60_000;
export const hoursLabel = (minutes: number): string => `${(minutes / 60).toFixed(minutes % 60 ? 1 : 0)} h`;
export const timeRange = (shift: Shift): string => `${timeOf(shift.start)}–${timeOf(shift.end)}`;
export const shiftLabel = (shift: Shift): string =>
  `${dayLabel(instantMs(shift.start))} ${timeRange(shift)} ${shift.role}`;

export function nameOf(org: Org, personId: string): string {
  return org.people.find((person) => person.id === personId)?.name ?? personId;
}

export function holders(state: State, shiftId: string): string[] {
  return state.assignments.filter((item) => item.shiftId === shiftId).map((item) => item.personId);
}

export const REASONS: Record<string, string> = {
  forbidden: "You are not allowed to do that.",
  invalid: "The request was not valid.",
  not_found: "That shift, person or swap no longer exists.",
  duplicate: "That already exists.",
  shift_cancelled: "The shift was cancelled.",
  shift_started: "The shift has already started.",
  already_assigned: "You already hold this shift.",
  capacity_full: "Someone else took the last slot first.",
  not_qualified: "You are not qualified for this role.",
  overlap: "It overlaps another shift of yours.",
  min_rest: "It leaves less than the minimum rest between shifts.",
  max_hours: "It would exceed the weekly hours limit.",
  not_assigned: "The person no longer holds that shift.",
  swap_closed: "The swap was already closed.",
};

export const reasonText = (reason: string): string => Object.hasOwn(REASONS, reason) ? REASONS[reason] : reason;

export function describeOperation(type: string, payload: Record<string, unknown>, state: State, org: Org): string {
  const shift = state.shifts[String(payload.shiftId)];
  const where = shift ? shiftLabel(shift) : "a shift";
  const who = payload.personId ? nameOf(org, String(payload.personId)) : "";
  switch (type) {
    case "claim_shift": return `Claim ${where}`;
    case "assign": return `Assign ${who} to ${where}`;
    case "unassign": return `Unassign ${who} from ${where}`;
    case "cancel_shift": return `Cancel ${where}`;
    case "create_shift": return `Create ${payload.role} shift ${dayLabel(instantMs(String(payload.start)))} ${timeOf(String(payload.start))}`;
    case "set_availability": return `Set availability for ${dayLabel(instantMs(`${payload.date}T00:00:00Z`))}`;
    case "set_preference": return `Mark ${where} as ${payload.preference}`;
    case "propose_swap": return `Offer ${where} to ${nameOf(org, String(payload.toPersonId))}`;
    case "accept_swap": return "Accept a swap";
    case "decline_swap": return "Decline a swap";
    case "withdraw_swap": return "Withdraw a swap";
    default: return type;
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
