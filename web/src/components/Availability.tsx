import { useState } from "react";
import { useApp, useSnapshot } from "../context";
import { DAY_MS, dateOf, dayLabel, mondayOf, timeOf } from "../format";

function Row({ personId, day }: { personId: string; day: number }) {
  const { device } = useApp();
  const state = useSnapshot(device).view.local;
  const date = dateOf(day);
  const window = state.availability[personId]?.[date]?.[0];
  const [on, setOn] = useState(Boolean(window));
  const [from, setFrom] = useState(window ? timeOf(window.start) : "08:00");
  const [to, setTo] = useState(window ? timeOf(window.end) : "18:00");
  const save = () => {
    const windows = on && to > from ? [{ start: `${date}T${from}:00Z`, end: `${date}T${to}:00Z` }] : [];
    void device.submit({ type: "set_availability", payload: { personId, date, windows } });
  };
  return (
    <li className="row-card avail">
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> <strong>{dayLabel(day)}</strong></label>
      <label>From<input type="time" value={from} disabled={!on} onChange={(e) => setFrom(e.target.value)} /></label>
      <label>To<input type="time" value={to} disabled={!on} onChange={(e) => setTo(e.target.value)} /></label>
      {on && to <= from && <span className="hint">End must be after start.</span>}
      <button className="btn small" onClick={save} disabled={on && to <= from}>Save</button>
      <span className="muted">{window ? `Saved ${timeOf(window.start)}–${timeOf(window.end)}` : "Not available"}</span>
    </li>
  );
}

export function Availability() {
  const { org, me } = useApp();
  const [week, setWeek] = useState(mondayOf(Date.now() + 7 * DAY_MS));
  const [personId, setPersonId] = useState(me.id);
  const days = Array.from({ length: 7 }, (_, i) => week + i * DAY_MS);
  return (
    <section aria-labelledby="avail-title">
      <div className="toolbar">
        <h1 id="avail-title">Availability</h1>
        <div className="row">
          {me.kind === "manager" && (
            <select aria-label="Person" value={personId} onChange={(e) => setPersonId(e.target.value)}>
              {org.people.filter((p) => p.kind === "staff").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <button className="btn small" aria-label="Previous week" onClick={() => setWeek(week - 7 * DAY_MS)}>←</button>
          <span className="mono">{dayLabel(week)}</span>
          <button className="btn small" aria-label="Next week" onClick={() => setWeek(week + 7 * DAY_MS)}>→</button>
        </div>
      </div>
      <p className="muted">Works offline. The newest edit wins when devices merge. Times are {org.timezone}.</p>
      <ul className="plain list" key={`${week}-${personId}`}>
        {days.map((day) => <Row key={day} personId={personId} day={day} />)}
      </ul>
    </section>
  );
}
