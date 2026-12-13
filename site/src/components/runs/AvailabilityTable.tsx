import type { ScheduleRun } from "@/server/runs/types";
import { dayLabel, daysOf, hoursText, staffOf } from "@/server/runs/views";

const DAY_START = 6 * 60;
const DAY_SPAN = 16 * 60;
const pos = (iso: string) => ((Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)) - DAY_START) / DAY_SPAN) * 100;

function DayBar({ run, personId, day }: { run: ScheduleRun; personId: string; day: string }) {
  const windows = run.availability[personId]?.[day] ?? [];
  const held = run.shifts.filter((s) => s.start.startsWith(day) && s.assigned.includes(personId));
  const label = `${windows.map((w) => `${w.start.slice(11, 16)} to ${w.end.slice(11, 16)}`).join(", ") || "Unavailable"}${held.length ? `; holds ${held.length} shift${held.length > 1 ? "s" : ""}` : ""}`;
  return (
    <div role="img" aria-label={`${dayLabel(day)}: ${label}`} className="relative h-6 rounded bg-surface-2">
      {windows.map((w) => <span key={w.start} className="absolute inset-y-0 rounded bg-ok-soft" style={{ left: `${pos(w.start)}%`, width: `${pos(w.end) - pos(w.start)}%` }} />)}
      {held.map((s) => <span key={s.shiftId} className="absolute inset-y-1 rounded-sm bg-accent" style={{ left: `${pos(s.start)}%`, width: `${pos(s.end) - pos(s.start)}%` }} />)}
    </div>
  );
}

export function AvailabilityTable({ run }: { run: ScheduleRun }) {
  const days = daysOf(run);
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[60rem] border-collapse text-sm">
        <caption className="sr-only">Availability windows and held shifts per person, 06:00 to 22:00</caption>
        <thead>
          <tr className="border-b border-line text-left">
            <th scope="col" className="px-3 py-2 font-semibold">Person</th>
            <th scope="col" className="px-3 py-2 font-semibold">Hours</th>
            {days.map((d) => <th key={d} scope="col" className="px-1 py-2 font-semibold">{dayLabel(d)}</th>)}
          </tr>
        </thead>
        <tbody>
          {staffOf(run).map((person) => {
            const minutes = run.hours[person.id] ?? 0;
            return (
              <tr key={person.id} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-medium">{person.name}<span className="block text-xs font-normal capitalize text-ink-2">{person.roles.join(", ")}</span></th>
                <td className="whitespace-nowrap px-3 py-2"><span className={minutes > person.maxWeeklyMinutes ? "text-bad" : ""}>{hoursText(minutes)}</span><span className="text-ink-2"> / {hoursText(person.maxWeeklyMinutes)}</span></td>
                {days.map((d) => <td key={d} className="px-1 py-2"><DayBar run={run} personId={person.id} day={d} /></td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
