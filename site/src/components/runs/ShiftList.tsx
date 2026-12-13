import Link from "next/link";
import type { ScheduleRun } from "@/server/runs/types";
import { dayLabel, timeOf } from "@/server/runs/views";
import { Pill } from "../ui/Badge";
import { ShiftClaims } from "./ShiftClaims";

export function ShiftList({ run, selected, filter }: { run: ScheduleRun; selected?: string; filter: "all" | "open" }) {
  const names = new Map(run.people.map((p) => [p.id, p.name]));
  const shifts = run.shifts.filter((s) => filter === "all" || s.assigned.length < s.capacity);
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
      {shifts.map((shift) => {
        const open = shift.capacity - shift.assigned.length;
        const active = shift.shiftId === selected;
        return (
          <li key={shift.shiftId} id={shift.shiftId} className={active ? "bg-accent-soft/50" : undefined}>
            <Link href={`?shift=${shift.shiftId}${filter === "open" ? "&filter=open" : ""}#${shift.shiftId}`} aria-expanded={active} scroll={false}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2">
              <span className="w-28 text-sm font-medium">{dayLabel(shift.start.slice(0, 10))}</span>
              <span className="w-24 font-mono text-sm">{timeOf(shift.start)}&ndash;{timeOf(shift.end)}</span>
              <span className="w-20 text-sm capitalize">{shift.role}</span>
              <span className="flex-1 truncate text-sm text-ink-2">{shift.assigned.map((id) => names.get(id)).join(", ") || "Unfilled"}</span>
              {open > 0 ? <Pill tone="wait">{open} open</Pill> : <Pill tone="ok">Full</Pill>}
            </Link>
            {active ? <ShiftClaims run={run} shiftId={shift.shiftId} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
