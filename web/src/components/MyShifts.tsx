import { useState } from "react";
import { useApp, useSnapshot } from "../context";
import { holders, nameOf, newId, shiftLabel, timeRange, dayLabel, instantMs } from "../format";

function SwapForm({ shiftId, onDone }: { shiftId: string; onDone: () => void }) {
  const { device, org, me } = useApp();
  const state = useSnapshot(device).view.local;
  const [to, setTo] = useState("");
  const [counter, setCounter] = useState("");
  const options = org.people.filter((p) => p.kind === "staff" && p.id !== me.id && p.roles.includes(state.shifts[shiftId].role));
  const theirs = state.assignments.filter((a) => a.personId === to);
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    void device.submit({
      type: "propose_swap",
      payload: { swapId: newId("swap"), shiftId, toPersonId: to, counterShiftId: counter || null },
    });
    onDone();
  };
  return (
    <form className="formrow inline" onSubmit={send}>
      <label>Offer to
        <select value={to} onChange={(e) => { setTo(e.target.value); setCounter(""); }} required>
          <option value="">Choose…</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>In return
        <select value={counter} onChange={(e) => setCounter(e.target.value)} disabled={!to}>
          <option value="">Nothing (give it away)</option>
          {theirs.map((a) => <option key={a.shiftId} value={a.shiftId}>{shiftLabel(state.shifts[a.shiftId])}</option>)}
        </select>
      </label>
      <button className="btn primary small" type="submit" disabled={!to}>Send offer</button>
      <button className="btn small" type="button" onClick={onDone}>Close</button>
    </form>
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

  return (
    <section aria-labelledby="mine-title">
      <h1 id="mine-title">My shifts</h1>
      <p className="summary"><span className="mono">{(minutes / 60).toFixed(1)} h</span> confirmed of <span className="mono">{me.maxWeeklyMinutes / 60} h</span> weekly limit</p>
      {ids.length === 0 ? (
        <div className="empty"><h2>No shifts yet</h2><p className="muted">Claim an open shift from the schedule. It stays pending until the server confirms it.</p></div>
      ) : (
        <ul className="plain list">
          {ids.map((id) => {
            const shift = state.shifts[id];
            const confirmed = mine.includes(id);
            return (
              <li key={id} className={`row-card ${confirmed ? "" : "ghost"}`}>
                <div>
                  <strong>{dayLabel(instantMs(shift.start))}</strong> <span className="mono">{timeRange(shift)}</span> <span className={`role r-${shift.role}`}>{shift.role}</span>
                  {shift.undesirable && <span className="chip warnchip">late</span>}
                  <div className="muted">{confirmed ? `With ${holders(state, id).filter((p) => p !== me.id).map((p) => nameOf(org, p)).join(", ") || "nobody else"}` : "Pending: waiting for the server"}</div>
                </div>
                {confirmed && open !== id && <button className="btn small" onClick={() => setOpen(id)}>Offer swap</button>}
                {open === id && <SwapForm shiftId={id} onDone={() => setOpen(undefined)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
