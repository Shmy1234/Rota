import { markedAvailable } from "../claimStatus";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useSnapshot } from "../context";
import { DAY_MS, dayLabel, dayName, dateOf, holders, mondayOf, instantMs, nameOf } from "../format";
import { matchesShiftFilter, nextGridCoord } from "../scheduleNav";
import type { Shift } from "../types";
import { Proposal } from "./Proposal";
import { NewShift } from "./NewShift";
import { ShiftCard } from "./ShiftCard";

function firstWeek(shifts: [string, Shift][]): number {
  const upcoming = shifts.filter(([, shift]) => !shift.cancelled && instantMs(shift.end) > Date.now());
  const earliest = Math.min(...upcoming.map(([, shift]) => instantMs(shift.start)));
  return mondayOf(Number.isFinite(earliest) ? earliest : Date.now());
}

export function Schedule({ available = false }: { available?: boolean }) {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const entries = useMemo(() => Object.entries(state.shifts), [state.shifts]);
  const [week, setWeek] = useState<number | undefined>(undefined);
  const [roleFilter, setRoleFilter] = useState("all");
  const [onlyOpen, setOnlyOpen] = useState(available);
  const gridRef = useRef<HTMLDivElement>(null);

  const monday = week ?? firstWeek(entries);
  const days = Array.from({ length: 7 }, (_, index) => monday + index * DAY_MS);
  const inWeek = entries.filter(([, s]) => instantMs(s.start) >= monday && instantMs(s.start) < monday + 7 * DAY_MS);
  const live = inWeek.filter(([, s]) => !s.cancelled);
  const slots = live.reduce((sum, [, s]) => sum + s.capacity, 0);
  const filled = live.reduce((sum, [id]) => sum + holders(snap.view.confirmed, id).length, 0);
  const late = new Map<string, number>();
  for (const [id, shift] of live) {
    if (shift.undesirable) for (const person of holders(snap.view.confirmed, id)) late.set(person, (late.get(person) ?? 0) + 1);
  }

  const dayColumns = days.map((day) => {
    const key = dateOf(day);
    return inWeek
      .filter(([id, s]) => dateOf(instantMs(s.start)) === key && matchesShiftFilter(s, holders(state, id).length, roleFilter, onlyOpen) && (!available || me.roles.includes(s.role)))
      .sort((a, b) => a[1].start.localeCompare(b[1].start));
  });
  const unmarked = me.kind === "staff" && dayColumns.some((day) => day.some(([id, shift]) => {
    const assigned = holders(state, id);
    return !shift.cancelled && instantMs(shift.start) > Date.now() && me.roles.includes(shift.role)
      && assigned.length < shift.capacity && !assigned.includes(me.id) && !markedAvailable(state, me, id);
  }));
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

  const jumpToDay = (day: number) => {
    const heading = document.getElementById(`schedule-day-${day}`);
    heading?.focus();
    heading?.scrollIntoView({ block: "start" });
  };

  const navigate = (day: number, index: number, key: string): boolean => {
    const target = nextGridCoord(counts, { day, index }, key);
    if (!target) return false;
    const node = gridRef.current?.querySelector<HTMLElement>(`[data-shift-cell="${target.day}-${target.index}"]`);
    if (!node) return false;
    node.focus();
    return true;
  };

  return (
    <section aria-labelledby="schedule-title" className={available ? "available-schedule" : undefined}>
      <div className="toolbar schedule-title">
        <div>
          <p className="eyebrow">{available ? `Week of ${dayLabel(monday)}` : "Weekly schedule"}</p>
          <h1 id="schedule-title">{available ? "Available shifts" : `Week of ${dayLabel(monday)}`}</h1>
        </div>
        <div className="row" role="group" aria-label="Week navigation">
          <button className="btn small" type="button" onClick={() => setWeek(monday - 7 * DAY_MS)} aria-label="Previous week (shortcut [)">←</button>
          <button className="btn small" type="button" onClick={() => setWeek(undefined)}>First open week</button>
          <button className="btn small" type="button" onClick={() => setWeek(monday + 7 * DAY_MS)} aria-label="Next week (shortcut ])">→</button>
        </div>
      </div>
      <div className="coverage" role="status" aria-label="Coverage summary">
        <p>{filled}/{slots} slots filled, {slots - filled} open</p>
        <div className="coverage-detail">
          {unmarked && <p id="schedule-availability">You have not marked yourself available for some open shifts.</p>}
          <p className="muted">Filled slots use server-confirmed assignments. Times in {org.timezone}.</p>
          {late.size > 0 && (
            <p className="muted">Late shifts held: {[...late].map(([id, n]) => `${nameOf(org, id)} ${n}`).join(", ")}</p>
          )}
        </div>
      </div>
      {me.kind === "manager" && slots > filled && <Proposal key={monday} weekStart={dateOf(monday)} />}
      <div className="schedule-actions">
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
      </div>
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
        <>
          <div className="day-jump" role="group" aria-label="Jump to a day">
            {days.map((day) => (
              <button key={day} className="btn" type="button" aria-label={`Jump to ${dayLabel(day)}`} onClick={() => jumpToDay(day)}>
                <span>{dayName(day)}</span>{" "}
                <strong className="mono">{new Date(day).getUTCDate()}</strong>
              </button>
            ))}
          </div>
          <div ref={gridRef} className="grid" role="region" aria-label="Weekly schedule. Use arrow keys to move between shifts.">
          {days.map((day, dayIndex) => {
            const today = dayColumns[dayIndex];
            return (
              <section key={day} className="day" aria-labelledby={`schedule-day-${day}`}>
                <h2 id={`schedule-day-${day}`} tabIndex={-1}>
                  <span className="weekday">{dayName(day)}</span>
                  <span className="date-number">{dayLabel(day).slice(4)}</span>
                </h2>
                {today.length === 0 && <p className="muted day-empty">No shifts</p>}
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
        </>
      )}
    </section>
  );
}
