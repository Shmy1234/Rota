import { useMemo, useState } from "react";
import { useApp, useSnapshot } from "../context";
import { DAY_MS, dayLabel, dateOf, holders, mondayOf, instantMs, nameOf } from "../format";
import type { Shift } from "../types";
import { NewShift } from "./NewShift";
import { ShiftCard } from "./ShiftCard";

function firstWeek(shifts: [string, Shift][]): number {
  const upcoming = shifts.filter(([, shift]) => !shift.cancelled && instantMs(shift.end) > Date.now());
  const earliest = Math.min(...upcoming.map(([, shift]) => instantMs(shift.start)));
  return mondayOf(Number.isFinite(earliest) ? earliest : Date.now());
}

export function Schedule() {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const entries = useMemo(() => Object.entries(state.shifts), [state.shifts]);
  const [week, setWeek] = useState<number | undefined>(undefined);
  const monday = week ?? firstWeek(entries);
  const days = Array.from({ length: 7 }, (_, index) => monday + index * DAY_MS);
  const inWeek = entries.filter(([, s]) => instantMs(s.start) >= monday && instantMs(s.start) < monday + 7 * DAY_MS);
  const live = inWeek.filter(([, s]) => !s.cancelled);
  const slots = live.reduce((sum, [, s]) => sum + s.capacity, 0);
  const filled = live.reduce((sum, [id]) => sum + holders(state, id).length, 0);
  const late = new Map<string, number>();
  for (const [id, shift] of live) {
    if (shift.undesirable) for (const person of holders(snap.view.confirmed, id)) late.set(person, (late.get(person) ?? 0) + 1);
  }

  return (
    <section aria-labelledby="schedule-title">
      <div className="toolbar">
        <h1 id="schedule-title">Week of {dayLabel(monday)}</h1>
        <div className="row">
          <button className="btn small" onClick={() => setWeek(monday - 7 * DAY_MS)} aria-label="Previous week">←</button>
          <button className="btn small" onClick={() => setWeek(undefined)}>First open week</button>
          <button className="btn small" onClick={() => setWeek(monday + 7 * DAY_MS)} aria-label="Next week">→</button>
        </div>
      </div>
      <p className="summary" aria-label="Coverage summary">
        <span className="mono">{filled}/{slots}</span> slots filled · <span className="mono">{slots - filled}</span> open
        {late.size > 0 && (
          <> · late shifts held: {[...late].map(([id, n]) => `${nameOf(org, id)} ${n}`).join(", ")}</>
        )}
        <span className="muted"> (counted from the server-confirmed schedule, times in {org.timezone})</span>
      </p>
      {me.kind === "manager" && <NewShift monday={monday} />}
      {inWeek.length === 0 ? (
        <div className="empty">
          <h2>No shifts this week</h2>
          <p className="muted">
            {me.kind === "manager" ? "Create a shift above, or browse to another week." : "The manager has not published shifts for this week yet."}
          </p>
        </div>
      ) : (
        <div className="grid">
          {days.map((day) => {
            const today = inWeek.filter(([, s]) => dateOf(instantMs(s.start)) === dateOf(day)).sort((a, b) => a[1].start.localeCompare(b[1].start));
            return (
              <section key={day} className="day" aria-label={dayLabel(day)}>
                <h2>{dayLabel(day)}</h2>
                {today.length === 0 && <p className="muted">No shifts</p>}
                {today.map(([id, shift]) => (
                  <ShiftCard key={id} shiftId={id} shift={shift} state={state} pending={snap.view.pending} me={me} org={org} device={device} />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
