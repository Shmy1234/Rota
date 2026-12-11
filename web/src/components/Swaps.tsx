import { useApp, useSnapshot } from "../context";
import { nameOf, shiftLabel } from "../format";

export function Swaps() {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const entries = Object.entries(state.swaps).filter(([, s]) => me.kind === "manager" || s.fromPersonId === me.id || s.toPersonId === me.id);
  const queued = (swapId: string, type: string) => snap.view.pending.some((p) => p.type === type && p.payload.swapId === swapId);
  const act = (type: string, swapId: string) => void device.submit({ type, payload: { swapId } });
  const label = (id: string | null) => (id && state.shifts[id] ? shiftLabel(state.shifts[id]) : "nothing");

  return (
    <section aria-labelledby="swaps-title">
      <h1 id="swaps-title">Swap requests</h1>
      {entries.length === 0 ? (
        <div className="empty"><h2>No swap requests</h2><p className="muted">Offer one of your shifts from My shifts. The other person sees it here, even if they are offline when you send it.</p></div>
      ) : (
        <ul className="plain list">
          {entries.map(([id, swap]) => {
            const incoming = swap.toPersonId === me.id;
            const outgoing = swap.fromPersonId === me.id;
            const waiting = ["accept_swap", "decline_swap", "withdraw_swap"].some((t) => queued(id, t));
            return (
              <li key={id} className="row-card">
                <div>
                  <strong>{nameOf(org, swap.fromPersonId)}</strong> offers <strong>{label(swap.shiftId)}</strong> to <strong>{nameOf(org, swap.toPersonId)}</strong> for {label(swap.counterShiftId)}
                  <div><span className={`chip status-${swap.status}`}>{swap.status}</span> {waiting && <span className="hint">Waiting for the server…</span>}</div>
                </div>
                {swap.status === "open" && !waiting && (
                  <div className="row">
                    {incoming && <button className="btn primary small" onClick={() => act("accept_swap", id)}>Accept</button>}
                    {incoming && <button className="btn small" onClick={() => act("decline_swap", id)}>Decline</button>}
                    {(outgoing || me.kind === "manager") && <button className="btn small" onClick={() => act("withdraw_swap", id)}>Withdraw</button>}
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
