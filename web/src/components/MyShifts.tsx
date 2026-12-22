import { ActionSheet } from "./ActionSheet";
import { assignedShifts } from "../returnShifts";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { SaveFailure, useLocalSave } from "../useLocalSave";
import { useApp, useSnapshot } from "../context";
import { holders, nameOf, newId, shiftLabel, timeRange, dayLabel, instantMs } from "../format";

type OfferProps = {
  shiftId: string;
  label: string;
  open: boolean;
  setActive: (id: string | undefined) => void;
};

function OfferSwap({ shiftId, label, open, setActive }: OfferProps) {
  const { device } = useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const offer = useLocalSave(device, `offer:${shiftId}`);
  const close = () => {
    if (offer.saving()) return;
    setActive(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <>
      <button
        ref={trigger}
        className="btn small"
        type="button"
        aria-haspopup="dialog"
        aria-label={`Offer swap for ${label}`}
        disabled={offer.busy}
        onClick={() => { offer.clearFailure(); setActive(shiftId); }}
      >
        Offer swap
      </button>
      {open && <SwapForm shiftId={shiftId} offer={offer} close={close} />}
    </>
  );
}

type SwapFormProps = { shiftId: string; offer: ReturnType<typeof useLocalSave>; close: () => void };

function SwapForm({ shiftId, offer, close }: SwapFormProps) {
  const { device, org, me } = useApp();
  const state = useSnapshot(device).view.local;
  const [to, setTo] = useState("");
  const [counter, setCounter] = useState<string | undefined>("");
  const warning = useId();
  const select = useRef<HTMLSelectElement>(null);
  const shift = state.shifts[shiftId];
  const options = org.people.filter((p) => p.kind === "staff" && p.id !== me.id && p.roles.includes(shift.role));
  const theirs = assignedShifts(state, to);
  if (counter && !theirs.some((a) => a.shiftId === counter)) setCounter(undefined);

  const { busy, failed, save } = offer;
  const lost = counter === undefined;
  useLayoutEffect(() => {
    if (lost && to && !busy) select.current?.focus();
  }, [lost, to, busy]);

  const changeRecipient = (recipient: string) => {
    setTo(recipient);
    if (counter) setCounter(undefined);
    offer.clearFailure();
  };

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    if (!to || lost) return;
    void save({
      type: "propose_swap",
      payload: { swapId: newId("swap"), shiftId, toPersonId: to, counterShiftId: counter || null },
    }, close);
  };

  return (
    <ActionSheet title="Offer a swap" onClose={close}>
      <div className="sheet-details"><strong>{shiftLabel(shift)} {org.timezone}</strong></div>
      <p>The offer saves on this device. If accepted, the exchange needs server confirmation.</p>
    <form
      className="sheet-form"
      aria-label={`Offer swap for ${shiftLabel(shift)}`}
      onSubmit={send}
    >
      <label>
        Offer to
        <select value={to} onChange={(e) => changeRecipient(e.target.value)} required disabled={busy}>
          <option value="">Choose…</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>
        In return
        <select ref={select} value={counter ?? "#choose"} disabled={!to || busy}
          aria-invalid={lost} aria-describedby={lost ? warning : undefined}
          onChange={(e) => { setCounter(e.target.value); offer.clearFailure(); }}>
          {lost && <option disabled value="#choose">Choose what to receive</option>}
          <option value="">Nothing (give it away)</option>
          {theirs.map((a) => <option key={a.shiftId} value={a.shiftId}>{shiftLabel(state.shifts[a.shiftId])}</option>)}
        </select>
      </label>
      {lost && <p className="banner bad" role="alert" id={warning}>
        The selected return shift is unavailable. Choose another shift or choose Nothing to give yours away.
      </p>}
      {failed && !lost && <p className="banner bad" role="alert">Could not save your offer. Try again.</p>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="btn primary" type="submit" disabled={!to || lost || busy}>{busy ? "Saving…" : "Send offer"}</button>
      </div>
    </form>
    </ActionSheet>
  );
}

function Preferences({ id, label }: { id: string; label: string }) {
  const { device, me } = useApp();
  const pref = useSnapshot(device).view.local.preferences[me.id]?.[id];
  const { save, busy, failed } = useLocalSave(device, `preference:${id}`);
  const toggle = (next: "prefer" | "avoid") => {
    const preference = pref === next ? "neutral" : next;
    void save({ type: "set_preference", payload: { personId: me.id, shiftId: id, preference } });
  };

  return (
    <>
      {(["prefer", "avoid"] as const).map((choice) => {
        const title = choice === "prefer" ? "Prefer" : "Avoid";
        return (
          <button key={choice} className="btn small" type="button" disabled={busy}
            aria-pressed={pref === choice} aria-label={`${title} ${label}`} onClick={() => toggle(choice)}>
            {title}
          </button>
        );
      })}
      {failed && <SaveFailure />}
    </>
  );
}

export function MyShifts() {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const mine = assignedShifts(state, me.id).map((a) => a.shiftId);
  const [active, setActive] = useState<string | { lost: string }>();
  const warning = useRef<HTMLParagraphElement>(null);
  const lost = typeof active === "object" ? active.lost : undefined;
  if (typeof active === "string" && !mine.includes(active)) setActive({ lost: active });
  if (lost && mine.includes(lost)) setActive(undefined);
  useLayoutEffect(() => {
    if (lost) warning.current?.focus();
  }, [lost]);
  const claims = snap.view.pending.filter((p) => p.type === "claim_shift" && p.payload.personId === me.id).map((p) => String(p.payload.shiftId));
  const ids = [...new Set([...mine, ...claims])].filter((id) => state.shifts[id]).sort((a, b) => state.shifts[a].start.localeCompare(state.shifts[b].start));
  const minutes = mine.reduce((sum, id) => sum + (instantMs(state.shifts[id].end) - instantMs(state.shifts[id].start)) / 60000, 0);
  const hours = Number((minutes / 60).toFixed(1));
  const maxHours = me.maxWeeklyMinutes / 60;
  const percent = maxHours > 0 ? Math.min(100, Math.round((minutes / me.maxWeeklyMinutes) * 100)) : 0;

  return (
    <section aria-labelledby="mine-title">
      <div className="toolbar agenda-title">
        <div>
          <p className="eyebrow">Personal schedule · {org.timezone}</p>
          <h1 id="mine-title">My shifts</h1>
        </div>
        <a className="btn primary" href="#/available">Available shifts</a>
      </div>
      {lost && <p ref={warning} tabIndex={-1} className="banner bad" role="alert">
        The offered shift is no longer assigned to you. Choose another confirmed shift to make a new offer.
      </p>}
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
                    <Preferences id={id} label={label} />
                    <OfferSwap shiftId={id} label={label} open={active === id} setActive={setActive} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
