import { useState } from "react";
import type { Device } from "../device";
import { holders, nameOf, timeRange, instantMs } from "../format";
import type { Org, Person, Shift, State } from "../types";
import type { Queued } from "../types";

type Props = {
  shiftId: string;
  shift: Shift;
  state: State;
  pending: Queued[];
  me: Person;
  org: Org;
  device: Device;
  compact?: boolean;
};

function availableFor(state: State, personId: string, shift: Shift): boolean {
  const windows = state.availability[personId]?.[shift.start.slice(0, 10)] ?? [];
  return windows.some((w) => instantMs(w.start) <= instantMs(shift.start) && instantMs(w.end) >= instantMs(shift.end));
}

export function ShiftCard({ shiftId, shift, state, pending, me, org, device, compact }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [picked, setPicked] = useState("");
  const held = holders(state, shiftId);
  const mine = pending.filter((item) => item.payload.shiftId === shiftId);
  const ghost = mine.filter((item) => item.type === "claim_shift" || item.type === "assign");
  const leaving = new Set(mine.filter((item) => item.type === "unassign").map((item) => String(item.payload.personId)));
  const claimPending = ghost.some((item) => item.payload.personId === me.id);
  const cancelPending = mine.some((item) => item.type === "cancel_shift");
  const full = held.length >= shift.capacity;
  const iHold = held.includes(me.id);
  const started = instantMs(shift.start) <= Date.now();
  const qualified = me.roles.includes(shift.role);
  const canClaim = me.kind === "staff" && !iHold && !claimPending && !shift.cancelled && !started && qualified;
  const assignable = org.people.filter(
    (person) => person.kind === "staff" && person.roles.includes(shift.role) && !held.includes(person.id),
  );
  const submit = (type: string, payload: Record<string, unknown>) => void device.submit({ type, payload });

  return (
    <article className={`shift ${shift.cancelled ? "cancelled" : ""} ${full ? "full" : ""}`} aria-label={`${shift.role} ${timeRange(shift)}`}>
      <header>
        <span className="mono time">{timeRange(shift)}</span>
        <span className={`role r-${shift.role}`}>{shift.role}</span>
        {shift.undesirable && <span className="chip warnchip" title="Undesirable shift">late</span>}
        <span className="mono cap" title="Filled / capacity">{held.length}/{shift.capacity}</span>
      </header>
      {shift.cancelled && <p className="muted">Cancelled</p>}
      <ul className="people">
        {held.map((id) => (
          <li key={id} className={`person ${id === me.id ? "me" : ""} ${leaving.has(id) ? "leaving" : ""}`}>
            {nameOf(org, id)}
            {leaving.has(id) && <em> · removal pending</em>}
            {me.kind === "manager" && !leaving.has(id) && !shift.cancelled && !compact && (
              <button className="x" aria-label={`Unassign ${nameOf(org, id)}`} onClick={() => submit("unassign", { shiftId, personId: id })}>×</button>
            )}
          </li>
        ))}
        {ghost.map((item) => (
          <li key={item.clientSeq} className="person ghost">
            {nameOf(org, String(item.payload.personId))} <em>· pending</em>
          </li>
        ))}
        {held.length + ghost.length === 0 && !shift.cancelled && <li className="muted open">Open</li>}
      </ul>
      {canClaim && !full && (
        <button className="btn primary small" onClick={() => submit("claim_shift", { shiftId, personId: me.id })}>
          Claim
        </button>
      )}
      {canClaim && full && <span className="muted">Full</span>}
      {canClaim && !full && !availableFor(state, me.id, shift) && (
        <p className="hint">You have not marked yourself available.</p>
      )}
      {me.kind === "staff" && claimPending && <p className="hint">Claim waiting for the server…</p>}
      {me.kind === "manager" && !shift.cancelled && !compact && (
        <div className="manage">
          <select aria-label="Assign a person" value={picked} onChange={(event) => setPicked(event.target.value)}>
            <option value="">Assign…</option>
            {assignable.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <button className="btn small" disabled={!picked} onClick={() => { submit("assign", { shiftId, personId: picked }); setPicked(""); }}>
            Assign
          </button>
          {cancelPending ? (
            <span className="hint">Cancel pending…</span>
          ) : confirming ? (
            <button className="btn danger small" onClick={() => { submit("cancel_shift", { shiftId }); setConfirming(false); }}>Confirm cancel</button>
          ) : (
            <button className="btn small" onClick={() => setConfirming(true)}>Cancel shift</button>
          )}
        </div>
      )}
    </article>
  );
}
