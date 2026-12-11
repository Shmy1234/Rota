import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useSnapshot } from "../context";
import { DAY_MS, dayLabel, dateOf, holders, mondayOf, instantMs, nameOf } from "../format";
import { matchesShiftFilter, nextGridCoord } from "../scheduleNav";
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
  const [roleFilter, setRoleFilter] = useState("all");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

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

  const dayColumns = days.map((day) => {
    const key = dateOf(day);
    return inWeek
      .filter(([id, s]) => dateOf(instantMs(s.start)) === key && matchesShiftFilter(s, holders(state, id).length, roleFilter, onlyOpen))
      .sort((a, b) => a[1].start.localeCompare(b[1].start));
  });
  const counts = dayColumns.map((column) => column.length);
  const visibleTotal = counts.reduce((sum, n) => sum + n, 0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "[") {
        event.preventDefault();
        setWeek(monday - 7 * DAY_MS);
      } else if (event.key === "]") {
        event.preventDefault();
        setWeek(monday + 7 * DAY_MS);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [monday]);

  const navigate = (day: number, index: number, key: string): boolean => {
    const target = nextGridCoord(counts, { day, index }, key);
    if (!target) return false;
    const node = gridRef.current?.querySelector<HTMLElement>(`[data-shift-cell="${target.day}-${target.index}"]`);
    if (!node) return false;
    node.focus();
    return true;
  };

  return (
    <section aria-labelledby="schedule-title">
      <div className="toolbar">
        <h1 id="schedule-title">Week of {dayLabel(monday)}</h1>
        <div className="row" role="group" aria-label="Week navigation">
          <button className="btn small" type="button" onClick={() => setWeek(monday - 7 * DAY_MS)} aria-label="Previous week (shortcut [)">←</button>
          <button className="btn small" type="button" onClick={() => setWeek(undefined)}>First open week</button>
          <button className="btn small" type="button" onClick={() => setWeek(monday + 7 * DAY_MS)} aria-label="Next week (shortcut ])">→</button>
        </div>
      </div>
      <p className="summary" aria-label="Coverage summary" aria-live="polite">
        <span className="mono">{filled}/{slots}</span> slots filled · <span className="mono">{slots - filled}</span> open
        {late.size > 0 && (
          <> · late shifts held: {[...late].map(([id, n]) => `${nameOf(org, id)} ${n}`).join(", ")}</>
        )}
        <span className="muted"> (counted from the server-confirmed schedule, times in {org.timezone})</span>
      </p>
      <div className="filters" role="group" aria-label="Filter shifts">
        <button className="btn small" type="button" aria-pressed={roleFilter === "all"} onClick={() => setRoleFilter("all")}>All roles</button>
        {org.roles.map((role) => (
          <button key={role} className="btn small" type="button" aria-pressed={roleFilter === role} onClick={() => setRoleFilter(role)}>
            {role}
          </button>
        ))}
        <button className="btn small" type="button" aria-pressed={onlyOpen} onClick={() => setOnlyOpen((v) => !v)}>
          Open only
        </button>
      </div>
      {me.kind === "manager" && <NewShift monday={monday} />}
      {inWeek.length === 0 ? (
        <div className="empty">
          <h2>No shifts this week</h2>
          <p className="muted">
            {me.kind === "manager" ? "Create a shift above, or browse to another week." : "The manager has not published shifts for this week yet."}
          </p>
        </div>
      ) : visibleTotal === 0 ? (
        <div className="empty">
          <h2>No matching shifts</h2>
          <p className="muted">No shifts match the current filter.</p>
          <button className="btn small" type="button" onClick={() => { setRoleFilter("all"); setOnlyOpen(false); }}>Clear filters</button>
        </div>
      ) : (
        <div ref={gridRef} className="grid" role="region" aria-label="Weekly schedule grid. Use arrow keys to move between shifts.">
          {days.map((day, dayIndex) => {
            const today = dayColumns[dayIndex];
            return (
              <section key={day} className="day" aria-label={dayLabel(day)}>
                <h2>{dayLabel(day)}</h2>
                {today.length === 0 && <p className="muted">No shifts</p>}
                {today.map(([id, shift], shiftIndex) => (
                  <ShiftCard
                    key={id}
                    shiftId={id}
                    shift={shift}
                    state={state}
                    pending={snap.view.pending}
                    me={me}
                    org={org}
                    device={device}
                    cellKey={`${dayIndex}-${shiftIndex}`}
                    onNavigate={(key) => navigate(dayIndex, shiftIndex, key)}
                  />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
