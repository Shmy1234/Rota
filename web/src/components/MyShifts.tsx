import { ActionSheet } from "./ActionSheet";
import { useRef, useState } from "react";
import { useApp, useSnapshot } from "../context";
import { holders, nameOf, newId, shiftLabel, timeRange, dayLabel, instantMs } from "../format";

function SwapForm({ shiftId, onDone }: { shiftId: string; onDone: () => void }) {
  const { device, org, me } = useApp();
  const state = useSnapshot(device).view.local;
  const [to, setTo] = useState("");
  const [counter, setCounter] = useState("");
  const shift = state.shifts[shiftId];
  const options = org.people.filter((p) => p.kind === "staff" && p.id !== me.id && p.roles.includes(shift.role));
  const theirs = state.assignments.filter((a) => a.personId === to && state.shifts[a.shiftId]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saving = useRef(false);

  const close = () => { if (!saving.current) onDone(); };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving.current || !to) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      await device.submit({
        type: "propose_swap",
        payload: { swapId: newId("swap"), shiftId, toPersonId: to, counterShiftId: counter || null },
      });
      onDone();
    } catch {
      setError(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <ActionSheet title="Offer a swap" onClose={close}>
      <div className="sheet-details"><strong>{shiftLabel(shift)} {org.timezone}</strong></div>
      <p>The offer saves on this device. If accepted, the exchange needs server confirmation.</p>
    <form
      className="sheet-form"
      aria-label={`Offer swap for ${shiftLabel(shift)}`}
      onSubmit={(event) => void send(event)}
    >
      <label>
        Offer to
        <select value={to} onChange={(e) => { setTo(e.target.value); setCounter(""); }} required disabled={busy}>
          <option value="">Choose…</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>
        In return
        <select value={counter} onChange={(e) => setCounter(e.target.value)} disabled={!to || busy}>
          <option value="">Nothing (give it away)</option>
          {theirs.map((a) => <option key={a.shiftId} value={a.shiftId}>{shiftLabel(state.shifts[a.shiftId])}</option>)}
        </select>
      </label>
      {error && <p className="banner bad" role="alert">Could not save your offer. Try again.</p>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="btn primary" type="submit" disabled={!to || busy}>{busy ? "Saving…" : "Send offer"}</button>
      </div>
    </form>
    </ActionSheet>
  );
}

export function MyShifts() {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const [open, setOpen] = useState<string | undefined>();
  const mine = state.assignments.filter((a) => a.personId === me.id).map((a) => a.shiftId);
  const claims = snap.view.pending.filter((p) => p.type === "claim_shift" && p.payload.personId === me.id).map((p) => String(p.payload.shiftId));
  const ids = [...new Set([...mine, ...claims])].filter((id) => state.shifts[id]).sort((a, b) => state.shifts[a].start.localeCompare(state.shifts[b].start));
  const minutes = mine.reduce((sum, id) => sum + (instantMs(state.shifts[id].end) - instantMs(state.shifts[id].start)) / 60000, 0);
  const hours = Number((minutes / 60).toFixed(1));
  const maxHours = me.maxWeeklyMinutes / 60;
  const percent = maxHours > 0 ? Math.min(100, Math.round((minutes / me.maxWeeklyMinutes) * 100)) : 0;

  const togglePref = (shiftId: string, next: "prefer" | "avoid") => {
    const current = state.preferences[me.id]?.[shiftId];
    const preference = current === next ? "neutral" : next;
    void device.submit({ type: "set_preference", payload: { personId: me.id, shiftId, preference } });
  };

  return (
    <section aria-labelledby="mine-title">
      <div className="toolbar agenda-title">
        <div>
          <p className="eyebrow">Personal schedule · {org.timezone}</p>
          <h1 id="mine-title">My shifts</h1>
        </div>
        <a className="btn primary" href="#/available">Available shifts</a>
      </div>
      <div className="summary">
        <div className="row">
          <span><span className="mono">{hours.toFixed(1)} h</span> confirmed of <span className="mono">{maxHours} h</span> weekly limit</span>
          <span className="muted mono">({percent}%)</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Confirmed weekly hours"
          aria-valuemin={0}
          aria-valuemax={maxHours}
          aria-valuenow={hours}
        >
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>
      {ids.length === 0 ? (
        <div className="empty"><h2>No shifts yet</h2><p className="muted">Claim an open shift from the schedule. It stays pending until the server confirms it.</p></div>
      ) : (
        <ul className="plain list agenda-list">
          {ids.map((id) => {
            const shift = state.shifts[id];
            const confirmed = mine.includes(id);
            const pref = state.preferences[me.id]?.[id];
            const label = shiftLabel(shift);
            return (
              <li key={id} className={`row-card ${confirmed ? "" : "ghost"}`}>
                <div>
                  <p className="agenda-date">{dayLabel(instantMs(shift.start))}</p>
                  <strong className="agenda-time">{timeRange(shift)}</strong>{" "}
                  <span className={`role r-${shift.role}`}>{shift.role}</span>
                  {shift.undesirable && <span className="chip warnchip">late</span>}
                  <div className="muted">
                    {confirmed
                      ? `Confirmed · ${holders(state, id).filter((p) => p !== me.id).map((p) => nameOf(org, p)).join(", ") || "Working solo"}`
                      : "Pending: waiting for the server"}
                  </div>
                </div>
                {confirmed && (
                  <div className="row">
                    <button
                      className="btn small"
                      type="button"
                      aria-pressed={pref === "prefer"}
                      aria-label={`Prefer ${label}`}
                      onClick={() => togglePref(id, "prefer")}
                    >
                      Prefer
                    </button>
                    <button
                      className="btn small"
                      type="button"
                      aria-pressed={pref === "avoid"}
                      aria-label={`Avoid ${label}`}
                      onClick={() => togglePref(id, "avoid")}
                    >
                      Avoid
                    </button>
                      <button
                        className="btn small"
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`Offer swap for ${label}`}
                        onClick={() => setOpen(id)}
                      >
                        Offer swap
                      </button>
                  </div>
                )}
                {open === id && <SwapForm shiftId={id} onDone={() => setOpen(undefined)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
