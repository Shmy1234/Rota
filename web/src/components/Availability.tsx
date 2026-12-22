import { useState } from "react";
import {
  defaultAvailabilityPerson,
  MAX_AVAILABILITY_WINDOWS,
  spansEqual,
  spansFromWindows,
  toPayloadWindows,
  validateSpans,
} from "../availabilityLogic";
import type { TimeSpan } from "../availabilityLogic";
import { SaveFailure, useLocalSave } from "../useLocalSave";
import { useApp, useSnapshot } from "../context";
import { DAY_MS, dateOf, dayLabel, mondayOf } from "../format";

function nextWindowDefaults(existing: readonly TimeSpan[]): TimeSpan {
  const last = existing[existing.length - 1];
  if (!last) return { from: "08:00", to: "18:00" };
  if (last.to < "18:00") return { from: last.to, to: "18:00" };
  if (last.to < "22:00") return { from: last.to, to: "22:00" };
  return { from: "18:00", to: "22:00" };
}

function Row({ personId, day }: { personId: string; day: number }) {
  const { device } = useApp();
  const state = useSnapshot(device).view.local;
  const date = dateOf(day);
  const saved = spansFromWindows(state.availability[personId]?.[date]);
  const { save: persist, busy, failed, clearFailure } = useLocalSave(device, `availability:${personId}:${date}`);
  const [draft, setDraft] = useState<TimeSpan[]>();
  const spans = draft ?? saved;

  const setSpans = (next: TimeSpan[]) => {
    setDraft(spansEqual(next, saved) ? undefined : next);
    clearFailure();
  };

  const revert = () => {
    setDraft(undefined);
    clearFailure();
  };

  const on = spans.length > 0;
  const problem = validateSpans(spans);
  const dirty = !spansEqual(spans, saved);
  const errorId = `avail-err-${date}`;

  const toggleDay = (checked: boolean) => {
    setSpans(checked ? (saved.length > 0 ? saved : [{ from: "08:00", to: "18:00" }]) : []);
  };

  const updateSpan = (index: number, field: "from" | "to", value: string) => {
    setSpans(spans.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)));
  };

  const addSpan = () => {
    if (spans.length >= MAX_AVAILABILITY_WINDOWS) return;
    setSpans([...spans, nextWindowDefaults(spans)]);
  };

  const removeSpan = (index: number) => {
    setSpans(spans.filter((_, idx) => idx !== index));
  };

  const save = () => {
    if (problem || !dirty) return;
    const windows = toPayloadWindows(date, spans);
    void persist({ type: "set_availability", payload: { personId, date, windows } }, revert);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (busy) return;
    if (event.key === "Escape" && dirty) {
      event.preventDefault();
      revert();
    } else if (event.key === "Enter" && !problem && dirty) {
      event.preventDefault();
      save();
    }
  };

  const summary = saved.length > 0 ? `Saved ${saved.map((w) => `${w.from}–${w.to}`).join(", ")}` : "Not available";

  return (
    <li className="row-card avail" onKeyDown={onKeyDown}>
      <label className="check">
        <input
          type="checkbox"
          disabled={busy}
          checked={on}
          aria-label={`Available on ${dayLabel(day)}`}
          onChange={(e) => toggleDay(e.target.checked)}
        />
        <strong>{dayLabel(day)}</strong>
      </label>
      <div className="avail-windows">
        {spans.map((span, index) => (
          <div key={index} className="avail-win-row">
            <label>
              From
              <input
                disabled={busy}
                type="time"
                value={span.from}
                aria-label={`${dayLabel(day)} window ${index + 1} start`}
                aria-invalid={Boolean(problem)}
                aria-describedby={problem ? errorId : undefined}
                onChange={(e) => updateSpan(index, "from", e.target.value)}
              />
            </label>
            <label>
              To
              <input
                disabled={busy}
                type="time"
                value={span.to}
                aria-label={`${dayLabel(day)} window ${index + 1} end`}
                aria-invalid={Boolean(problem)}
                aria-describedby={problem ? errorId : undefined}
                onChange={(e) => updateSpan(index, "to", e.target.value)}
              />
            </label>
            {spans.length > 1 && (
              <button
                className="btn small"
                type="button"
                aria-label={`Remove window ${index + 1} on ${dayLabel(day)}`}
                disabled={busy}
                onClick={() => removeSpan(index)}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="row">
          {on && spans.length < MAX_AVAILABILITY_WINDOWS && (
            <button
              className="btn small"
              type="button"
              aria-label={`Add availability window on ${dayLabel(day)}`}
              disabled={busy}
              onClick={addSpan}
            >
              + Window
            </button>
          )}
          <button
            className={`btn small ${dirty ? "primary" : ""}`}
            type="button"
            onClick={save}
            disabled={busy || Boolean(problem) || !dirty}
          >
            Save
          </button>
          {dirty && (
            <button className="btn small" type="button" disabled={busy} onClick={revert}>
              Revert
            </button>
          )}
          <span className="muted" role="status" aria-live="polite">
            {dirty ? "Unsaved changes" : summary}
          </span>
        </div>
        {failed && <SaveFailure />}
        {problem && <span id={errorId} className="hint" role="alert">{problem}</span>}
      </div>
    </li>
  );
}

export function Availability() {
  const { org, me } = useApp();
  const [week, setWeek] = useState(mondayOf(Date.now() + 7 * DAY_MS));
  const [personId, setPersonId] = useState(() => defaultAvailabilityPerson(org, me));
  const days = Array.from({ length: 7 }, (_, i) => week + i * DAY_MS);

  return (
    <section aria-labelledby="avail-title">
      <div className="toolbar">
        <div>
          <p className="eyebrow">Weekly hours</p>
          <h1 id="avail-title">Availability</h1>
        </div>
        <div className="row">
          {me.kind === "manager" && (
            <select aria-label="Staff member" value={personId} onChange={(e) => setPersonId(e.target.value)}>
              {org.people.filter((p) => p.kind === "staff").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <div className="row" role="group" aria-label="Availability week navigation">
            <button className="btn small" type="button" aria-label="Previous week" onClick={() => setWeek(week - 7 * DAY_MS)}>←</button>
            <span className="mono">{dayLabel(week)}</span>
            <button className="btn small" type="button" aria-label="Next week" onClick={() => setWeek(week + 7 * DAY_MS)}>→</button>
          </div>
        </div>
      </div>
      <p className="muted page-note">Works offline. Add up to 4 non-overlapping windows per day; the newest edit wins when devices merge. Times are {org.timezone}.</p>
      <ul className="plain list" key={`${week}-${personId}`}>
        {days.map((day) => <Row key={day} personId={personId} day={day} />)}
      </ul>
    </section>
  );
}
