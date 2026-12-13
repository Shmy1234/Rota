import type { Claim, Person, RunShift, ScheduleRun, SyncRun } from "./types";

export const REASONS: Record<string, string> = {
  capacity_full: "the slot was already filled",
  min_rest: "it would leave less than 10 hours of rest",
  overlap: "it overlaps another shift",
  max_hours: "it would pass the weekly hour cap",
  not_qualified: "the person does not hold that role",
  swap_closed: "the swap was already closed",
  already_assigned: "the person already holds it",
  not_assigned: "the person does not hold the shift",
  shift_started: "the shift already started",
  shift_cancelled: "the shift was cancelled",
  forbidden: "only the manager may do that",
};

export const reasonText = (reason?: string) => (reason ? REASONS[reason] ?? reason.replaceAll("_", " ") : "");
export const minutesOf = (shift: Pick<RunShift, "start" | "end">) => (Date.parse(shift.end) - Date.parse(shift.start)) / 60_000;
export const staffOf = (run: ScheduleRun) => run.people.filter((p) => p.kind === "staff");
export const coverage = (run: ScheduleRun) => Math.round((run.totals.filled / run.totals.slots) * 100);
export const openShifts = (run: ScheduleRun) => run.shifts.filter((s) => s.assigned.length < s.capacity);

export function claimsFor(run: ScheduleRun, personId: string): Claim[] {
  return run.claims.filter((c) => c.personId === personId);
}

export function managerView(run: ScheduleRun) {
  return {
    canPublish: run.solver.status === "optimal" || run.solver.status === "feasible",
    openSlots: run.totals.open,
    rejectionsByReason: countBy(run.claims.filter((c) => c.outcome === "rejected"), (c) => c.reason ?? "unknown"),
    shifts: run.shifts,
  };
}

export function staffView(run: ScheduleRun, personId: string) {
  const person = run.people.find((p) => p.id === personId && p.kind === "staff");
  if (!person) return undefined;
  const mine = run.shifts.filter((s) => s.assigned.includes(personId));
  const claims = claimsFor(run, personId);
  const claimable = claims.filter((c) => c.outcome === "confirmed").map((c) => c.shiftId);
  return { person, mine, claims, claimable, minutes: run.hours[personId] ?? 0, canPublish: false };
}

export type Conflict = { personId: string; kind: "overlap" | "min_rest" | "max_hours" | "not_qualified"; shiftIds: string[] };

function pairConflicts(person: Person, held: RunShift[], restMinutes: number): Conflict[] {
  const sorted = [...held].sort((a, b) => a.start.localeCompare(b.start));
  const found: Conflict[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = (Date.parse(sorted[i].start) - Date.parse(sorted[i - 1].end)) / 60_000;
    if (gap < 0) found.push({ personId: person.id, kind: "overlap", shiftIds: [sorted[i - 1].shiftId, sorted[i].shiftId] });
    else if (gap < restMinutes) found.push({ personId: person.id, kind: "min_rest", shiftIds: [sorted[i - 1].shiftId, sorted[i].shiftId] });
  }
  return found;
}

export function conflictsIn(run: ScheduleRun, restMinutes = 600): Conflict[] {
  return run.people.flatMap((person) => {
    const held = run.shifts.filter((s) => s.assigned.includes(person.id));
    const total = held.reduce((sum, s) => sum + minutesOf(s), 0);
    const unqualified = held.filter((s) => !person.roles.includes(s.role)).map((s) => s.shiftId);
    return [
      ...pairConflicts(person, held, restMinutes),
      ...(total > person.maxWeeklyMinutes ? [{ personId: person.id, kind: "max_hours" as const, shiftIds: held.map((s) => s.shiftId) }] : []),
      ...(unqualified.length > 0 ? [{ personId: person.id, kind: "not_qualified" as const, shiftIds: unqualified }] : []),
    ];
  });
}

export function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const k = key(item);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
}

export function syncOutcome(run: SyncRun) {
  const last = run.frames.at(-1)!;
  const ops = last.phones.flatMap((p) => p.ops.map((op) => ({ ...op, name: p.name, personId: p.personId })));
  return {
    confirmed: ops.filter((o) => o.status === "confirmed"),
    rejected: ops.filter((o) => o.status === "rejected"),
  };
}

export function daysOf(run: ScheduleRun) {
  return [...new Set(run.shifts.map((s) => s.start.slice(0, 10)))].sort();
}

export const timeOf = (iso: string) => iso.slice(11, 16);
export const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const hoursText = (minutes: number) => `${Math.round((minutes / 60) * 10) / 10} h`;
