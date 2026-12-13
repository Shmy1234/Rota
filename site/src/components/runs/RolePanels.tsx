import type { ScheduleRun } from "@/server/runs/types";
import { conflictsIn, hoursText, managerView, reasonText, staffView } from "@/server/runs/views";
import { Pill, Stat } from "../ui/Badge";

export function ManagerPanel({ run }: { run: ScheduleRun }) {
  const view = managerView(run);
  const conflicts = conflictsIn(run);
  const published = run.publish.outcome === "confirmed";
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Solver" value={run.solver.status} tone={view.canPublish ? "ok" : "wait"} />
      <Stat label="Slots filled" value={`${run.totals.filled} of ${run.totals.slots}`} />
      <Stat label="Publish" value={published ? "Confirmed by the ledger" : "Not submitted"} tone={published ? "ok" : "wait"} />
      <Stat label="Conflicts in held shifts" value={String(conflicts.length)} tone={conflicts.length === 0 ? "ok" : "bad"} />
      {!view.canPublish ? (
        <p className="sm:col-span-2 lg:col-span-4 text-sm text-ink-2">
          No full week fits these limits, so the manager keeps the seeded week and {view.openSlots} slots stay open for staff to claim. Only the manager can publish.
        </p>
      ) : null}
    </div>
  );
}

export function StaffPanel({ run, personId }: { run: ScheduleRun; personId: string }) {
  const view = staffView(run, personId);
  if (!view) return null;
  const rejected = view.claims.filter((c) => c.outcome === "rejected");
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat label={`${view.person.name}'s shifts`} value={String(view.mine.length)} />
      <Stat label="Hours against the cap" value={`${hoursText(view.minutes)} of ${hoursText(view.person.maxWeeklyMinutes)}`} />
      <Stat label="Open slots they can claim" value={String(view.claimable.length)} tone={view.claimable.length > 0 ? "ok" : "plain"} />
      <div className="sm:col-span-3 flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <Pill tone="plain">Staff cannot publish</Pill>
        {rejected.slice(0, 3).map((c) => <Pill key={c.shiftId} tone="bad">{c.shiftId}: {reasonText(c.reason)}</Pill>)}
      </div>
    </div>
  );
}
