import Link from "next/link";
import type { ScheduleRun } from "@/server/runs/types";
import { dayLabel, daysOf, timeOf } from "@/server/runs/views";

type Props = { run: ScheduleRun; highlight?: string; claimable?: string[] };

export function WeekGrid({ run, highlight, claimable = [] }: Props) {
  const names = new Map(run.people.map((p) => [p.id, p.name]));
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <div className="grid min-w-[56rem] grid-cols-7 divide-x divide-line">
        {daysOf(run).map((day) => (
          <section key={day} aria-label={dayLabel(day)} className="flex flex-col">
            <h3 className="border-b border-line bg-surface-2 px-2 py-2 text-sm font-semibold">{dayLabel(day)}</h3>
            <ul className="flex flex-col gap-1.5 p-1.5">
              {run.shifts.filter((s) => s.start.startsWith(day)).map((shift) => {
                const open = shift.capacity - shift.assigned.length;
                const mine = highlight ? shift.assigned.includes(highlight) : false;
                const canClaim = claimable.includes(shift.shiftId);
                const tone = mine ? "border-accent bg-accent-soft" : open > 0 ? "border-wait border-dashed bg-wait-soft" : "border-line bg-surface";
                return (
                  <li key={shift.shiftId}>
                    <Link href={`/app/shifts/${run.id}?shift=${shift.shiftId}`} className={`block rounded-md border px-2 py-1.5 text-xs hover:border-line-strong ${tone}`}>
                      <span className="flex justify-between font-mono"><span>{timeOf(shift.start)}&ndash;{timeOf(shift.end)}</span>{shift.undesirable ? <span title="Late shift">late</span> : null}</span>
                      <span className="block font-medium capitalize">{shift.role}</span>
                      <span className="block truncate text-ink-2">{shift.assigned.map((id) => names.get(id)).join(", ") || "Unfilled"}</span>
                      {open > 0 ? <span className="block font-medium text-wait">{open} open{canClaim ? ", you can claim" : ""}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
