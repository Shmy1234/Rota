import { ActionSheet } from "./ActionSheet";
import { useId, useRef, useState } from "react";
import type { Device } from "../device";
import { holders, nameOf, timeRange, instantMs, shiftLabel } from "../format";
import type { Org, Person, Queued, Shift, State } from "../types";

type Props = {
  shiftId: string;
  shift: Shift;
  state: State;
  pending: Queued[];
  me: Person;
  org: Org;
  device: Device;
  compact?: boolean;
  cellKey?: string;
  onNavigate?: (key: string) => boolean;
};

function availableFor(state: State, personId: string, shift: Shift): boolean {
  const windows = state.availability[personId]?.[shift.start.slice(0, 10)] ?? [];
  return windows.some((w) => instantMs(w.start) <= instantMs(shift.start) && instantMs(w.end) >= instantMs(shift.end));
}

export function ShiftCard({ shiftId, shift, state, pending, me, org, device, compact, cellKey, onNavigate }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState(false);
  const claimLock = useRef(false);
  const shiftRef = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const unavailHintId = useId();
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
  const range = timeRange(shift);
  const showUnavail = canClaim && !full && !availableFor(state, me.id, shift);
  const pref = state.preferences[me.id]?.[shiftId];

  const overlap = claimOpen && state.assignments.some(({ shiftId: id, personId }) => {
    const other = state.shifts[id];
    return personId === me.id && id !== shiftId && other && !other.cancelled
      && instantMs(other.start) < instantMs(shift.end) && instantMs(shift.start) < instantMs(other.end);
  });

  const closeClaim = () => {
    if (!claimLock.current) setClaimOpen(false);
  };

  const confirmClaim = async () => {
    if (claimLock.current || !canClaim || full) return;
    claimLock.current = true;
    setClaimBusy(true);
    setClaimError(false);
    try {
      await device.submit({ type: "claim_shift", payload: { shiftId, personId: me.id } });
      setClaimOpen(false);
      requestAnimationFrame(() => shiftRef.current?.focus());
    } catch {
      setClaimError(true);
    } finally {
      claimLock.current = false;
      setClaimBusy(false);
    }
  };

  const stopConfirming = () => {
    setConfirming(false);
    cancelRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" && confirming) {
      event.preventDefault();
      stopConfirming();
      return;
    }
    if (event.target === event.currentTarget && onNavigate && onNavigate(event.key)) {
      event.preventDefault();
    }
  };

  return (
    <article
      ref={shiftRef}
      className={`shift ${shift.cancelled ? "cancelled" : ""} ${full ? "full" : ""}`}
      data-role={shift.role}
      tabIndex={compact ? undefined : 0}
      data-shift-cell={cellKey}
      onKeyDown={handleKeyDown}
      aria-label={`${shift.role} ${range}, ${held.length} of ${shift.capacity} filled${shift.cancelled ? ", cancelled" : ""}`}
    >
      <header>
        <span className="mono time">{range}</span>
        <span className="mono cap" aria-label={`${held.length} of ${shift.capacity} slots filled`}>{held.length}/{shift.capacity}</span>
        <span className={`role r-${shift.role}`}>{shift.role}</span>
        {shift.undesirable && <span className="chip warnchip" title="Undesirable shift">late</span>}
        {pref && <span className="chip" title={`Preference: ${pref}`}>{pref}</span>}
      </header>
      {shift.cancelled && <p className="muted">Cancelled</p>}
      <ul className="people">
        {held.map((id) => (
          <li key={id} className={`person ${id === me.id ? "me" : ""} ${leaving.has(id) ? "leaving" : ""}`}>
            {nameOf(org, id)}
            {leaving.has(id) && <em> · removal pending</em>}
            {me.kind === "manager" && !leaving.has(id) && !shift.cancelled && !compact && (
              <button
                className="x"
                type="button"
                aria-label={`Unassign ${nameOf(org, id)} from ${shift.role} ${range}`}
                onClick={() => submit("unassign", { shiftId, personId: id })}
              >
                ×
              </button>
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
        <button
          className="btn primary claim"
          type="button"
          aria-label={`Claim ${shift.role} ${range}`}
          aria-describedby={showUnavail ? unavailHintId : undefined}
          onClick={() => { setClaimError(false); setClaimOpen(true); }}
        >
          Claim
        </button>
      )}
      {claimOpen && (
        <ActionSheet title="Claim this shift?" onClose={closeClaim}>
          <div className="sheet-details">
            <strong>{shiftLabel(shift)} {org.timezone}</strong>
            <p>{full ? "All slots are filled." : `${shift.capacity - held.length} of ${shift.capacity} slots open`}</p>
          </div>
          <p>Your claim saves on this device and stays pending until the server checks it.</p>
          {!canClaim && !claimBusy && <p className="hint">This shift is no longer available for you to claim.</p>}
          {showUnavail && <p className="hint">You have not marked yourself available.</p>}
          {overlap && <p className="hint">This overlaps one of your confirmed shifts.</p>}
          {claimError && <p className="banner bad" role="alert">Could not save your claim. Try again.</p>}
          <div className="modal-actions">
            <button className="btn" type="button" onClick={closeClaim} disabled={claimBusy}>Cancel</button>
            <button className="btn primary" type="button" disabled={claimBusy || !canClaim || full}
              onClick={() => void confirmClaim()}>{claimBusy ? "Saving…" : "Confirm claim"}</button>
          </div>
        </ActionSheet>
      )}
      {canClaim && full && <span className="muted">Full</span>}
      {showUnavail && (
        <p id={unavailHintId} className="hint">You have not marked yourself available.</p>
      )}
      {me.kind === "staff" && claimPending && <p className="hint" role="status">Claim waiting for the server…</p>}
      {me.kind === "manager" && !shift.cancelled && !compact && (
        <div className="manage">
          <select
            aria-label={`Assign a person to ${shift.role} ${range}`}
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">Assign…</option>
            {assignable.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <button
            className="btn small"
            type="button"
            disabled={!picked}
            onClick={() => { submit("assign", { shiftId, personId: picked }); setPicked(""); }}
          >
            Assign
          </button>
          {cancelPending ? (
            <span className="hint" role="status">Cancel pending…</span>
          ) : (
            <div className="shift-cancel">
              <button
                ref={cancelRef}
                className="btn quiet small"
                type="button"
                aria-label={`Cancel shift: ${shift.role} ${range}`}
                aria-expanded={confirming}
                onClick={() => setConfirming(!confirming)}
              >
                Cancel shift
              </button>
              {confirming && <div className="row">
              <button
                className="btn danger small"
                type="button"
                aria-label={`Confirm cancel ${shift.role} ${range}`}
                onClick={() => { submit("cancel_shift", { shiftId }); setConfirming(false); }}
              >
                Confirm cancel
              </button>
              <button className="btn small" type="button" onClick={stopConfirming}>
                Keep
              </button>
              </div>}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
