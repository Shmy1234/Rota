import type { Run, ScheduleRun, SyncRun } from "../runs/types";
import { claimsFor, conflictsIn, countBy, hoursText, minutesOf, openShifts, reasonText, staffOf, syncOutcome } from "../runs/views";

export function fairSuggestion(run: ScheduleRun, limit = 8) {
  const hours = new Map(Object.entries(run.hours));
  const draftShifts = run.shifts.map((s) => ({ ...s, assigned: [...s.assigned] }));
  const picks: { shiftId: string; personId: string; name: string; minutes: number }[] = [];
  for (const shift of openShifts(run).slice(0, limit)) {
    const idx = draftShifts.findIndex((s) => s.shiftId === shift.shiftId);
    if (idx < 0) continue;
    const candidates = run.claims.filter((c) => c.shiftId === shift.shiftId && c.outcome === "confirmed")
      .map((c) => run.people.find((p) => p.id === c.personId)!)
      .filter((p) => (hours.get(p.id) ?? 0) + minutesOf(shift) <= p.maxWeeklyMinutes)
      .sort((a, b) => (hours.get(a.id) ?? 0) - (hours.get(b.id) ?? 0) || a.id.localeCompare(b.id));
    const chosen = candidates.find((p) => {
      const nextShifts = draftShifts.map((s, i) => (i === idx ? { ...s, assigned: [...s.assigned, p.id] } : s));
      return conflictsIn({ ...run, shifts: nextShifts }).length === 0;
    });
    if (!chosen) continue;
    draftShifts[idx] = { ...draftShifts[idx], assigned: [...draftShifts[idx].assigned, chosen.id] };
    hours.set(chosen.id, (hours.get(chosen.id) ?? 0) + minutesOf(shift));
    picks.push({ shiftId: shift.shiftId, personId: chosen.id, name: chosen.name, minutes: hours.get(chosen.id)! });
  }
  return picks;
}

function scheduleStub(run: ScheduleRun) {
  const lines = [`Run ${run.title}: the solver returned ${run.solver.status}, and ${run.totals.filled} of ${run.totals.slots} slots are filled.`];
  const picks = fairSuggestion(run);
  if (picks.length > 0) {
    lines.push("", "A fair draft for the open slots, giving each one to the eligible person with the fewest hours:");
    for (const p of picks) lines.push(`- ${p.name} takes [shift:${p.shiftId}], ${hoursText(p.minutes)} after this shift.`);
  }
  const rejected = run.claims.filter((c) => c.outcome === "rejected");
  const reasons = Object.entries(countBy(rejected, (c) => c.reason ?? "unknown")).sort((a, b) => b[1] - a[1]);
  if (reasons.length > 0) {
    lines.push("", "Why other claims would be refused:");
    for (const [reason, count] of reasons.slice(0, 3)) {
      const example = rejected.find((c) => c.reason === reason)!;
      lines.push(`- ${count} claim checks fail because ${reasonText(reason)}, for example [shift:${example.shiftId}].`);
    }
  }
  const conflicts = conflictsIn(run);
  lines.push("", conflicts.length === 0
    ? "The conflict check found no overlaps, rest breaks under 10 hours or hour caps exceeded in the current week."
    : `The conflict check found ${conflicts.length} problems, starting with [shift:${conflicts[0].shiftIds[0]}].`);
  return lines.join("\n");
}

function syncStub(run: SyncRun) {
  const { confirmed, rejected } = syncOutcome(run);
  const shift = run.shiftIds[0];
  const lines = [`Scene ${run.title} on [shift:${shift}]. Reconnect order: ${run.settings.reconnectOrder.join(", ")}.`];
  for (const op of confirmed) lines.push(`- ${op.name}: ${op.label} confirmed at [seq:${op.seq}], because it reached the ledger first.`);
  for (const op of rejected) lines.push(`- ${op.name}: ${op.label} rejected because ${reasonText(op.reason)}.`);
  lines.push("", "Phones never confirm an exclusive action on their own. The ledger decides in arrival order, whatever the device clocks say.");
  return lines.join("\n");
}

export function stubAnswer(run: Run | undefined) {
  if (!run) return "Pick a schedule or a sync scene first, so I can cite its shifts.";
  return run.kind === "schedule" ? scheduleStub(run) : syncStub(run);
}

export function contextFor(run: Run) {
  if (run.kind === "sync") {
    return JSON.stringify({ title: run.title, settings: run.settings, final: run.frames.at(-1), ledger: run.ledger });
  }
  return JSON.stringify({
    title: run.title, settings: run.settings, solver: run.solver, publish: run.publish, totals: run.totals,
    open: openShifts(run).map((s) => ({ shiftId: s.shiftId, role: s.role, start: s.start, end: s.end })),
    staff: staffOf(run).map((p) => ({ id: p.id, name: p.name, roles: p.roles, minutes: run.hours[p.id], cap: p.maxWeeklyMinutes,
      claimable: claimsFor(run, p.id).filter((c) => c.outcome === "confirmed").map((c) => c.shiftId) })),
    rejectedClaims: countBy(run.claims.filter((c) => c.outcome === "rejected"), (c) => `${c.reason}`),
    conflicts: conflictsIn(run),
  });
}

export const SYSTEM_PROMPT = [
  "You are Rota's scheduling copilot for a simulated cafe week. Answer only from the JSON run data given.",
  "Draft fair rota suggestions and explain scheduling conflicts in plain words.",
  "Cite every shift you mention as [shift:SHIFT_ID] and ledger entries as [seq:N]. Never invent shifts, people or numbers.",
  "Keep answers under 180 words. If the data cannot answer, say so.",
].join(" ");
