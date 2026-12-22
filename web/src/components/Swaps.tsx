import { useState } from "react";
import { SaveFailure, useLocalSave } from "../useLocalSave";
import { useApp, useSnapshot } from "../context";
import { nameOf, shiftLabel } from "../format";

type SwapFilter = "all" | "open" | "closed";

type ActionProps = {
  id: string;
  incoming: boolean;
  withdraw: boolean;
  fromName: string;
  toName: string;
  shiftText: string;
};

function SwapActions({ id, incoming, withdraw, fromName, toName, shiftText }: ActionProps) {
  const { device } = useApp();
  const { save, busy, failed } = useLocalSave(device, `swap:${id}`);
  const act = (type: string) => void save({ type, payload: { swapId: id } });

  return (
    <div className="row">
      {incoming && (
        <>
          <button className="btn primary small" type="button" disabled={busy}
            aria-label={`Accept swap from ${fromName} for ${shiftText}`} onClick={() => act("accept_swap")}>
            Accept
          </button>
          <button className="btn small" type="button" disabled={busy}
            aria-label={`Decline swap from ${fromName} for ${shiftText}`} onClick={() => act("decline_swap")}>
            Decline
          </button>
        </>
      )}
      {withdraw && (
        <button className="btn small" type="button" disabled={busy}
          aria-label={`Withdraw swap from ${fromName} to ${toName} for ${shiftText}`} onClick={() => act("withdraw_swap")}>
          Withdraw
        </button>
      )}
      {failed && <SaveFailure />}
    </div>
  );
}

export function Swaps() {
  const { device, org, me } = useApp();
  const snap = useSnapshot(device);
  const [filter, setFilter] = useState<SwapFilter>("all");
  const state = snap.view.local;
  const relevant = Object.entries(state.swaps)
    .filter(([, s]) => me.kind === "manager" || s.fromPersonId === me.id || s.toPersonId === me.id)
    .sort(([, a], [, b]) => Number(b.status === "open") - Number(a.status === "open"));
  const openCount = relevant.filter(([, s]) => s.status === "open").length;
  const closedCount = relevant.length - openCount;
  const entries = relevant.filter(([, s]) =>
    filter === "all" ? true : filter === "open" ? s.status === "open" : s.status !== "open",
  );
  const queued = (swapId: string, type: string) => snap.view.pending.some((p) => p.type === type && p.payload.swapId === swapId);
  const label = (id: string | null) => (id && state.shifts[id] ? shiftLabel(state.shifts[id]) : "nothing");

  return (
    <section aria-labelledby="swaps-title">
      <div className="toolbar">
        <div>
          <p className="eyebrow">Shift exchange</p>
          <h1 id="swaps-title">Swap requests</h1>
        </div>
        {relevant.length > 0 && (
          <div className="filters" role="group" aria-label="Filter swap requests">
            <button className="btn small" type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All ({relevant.length})
            </button>
            <button className="btn small" type="button" aria-pressed={filter === "open"} onClick={() => setFilter("open")}>
              Open ({openCount})
            </button>
            <button className="btn small" type="button" aria-pressed={filter === "closed"} onClick={() => setFilter("closed")}>
              Closed ({closedCount})
            </button>
          </div>
        )}
      </div>
      {relevant.length === 0 ? (
        <div className="empty"><h2>No swap requests</h2><p className="muted">Offer one of your shifts from My shifts. The other person sees it here, even if they are offline when you send it.</p></div>
      ) : entries.length === 0 ? (
        <div className="empty"><h2>No {filter} swaps</h2><p className="muted">Try switching the filter above.</p></div>
      ) : (
        <ul className="plain list">
          {entries.map(([id, swap]) => {
            const incoming = swap.toPersonId === me.id;
            const outgoing = swap.fromPersonId === me.id;
            const waiting = ["accept_swap", "decline_swap", "withdraw_swap"].some((t) => queued(id, t));
            const fromName = nameOf(org, swap.fromPersonId);
            const toName = nameOf(org, swap.toPersonId);
            const shiftText = label(swap.shiftId);
            return (
              <li key={id} className="row-card">
                <div>
                  <strong>{fromName}</strong> offers <strong>{shiftText}</strong> to <strong>{toName}</strong> for {label(swap.counterShiftId)}
                  <div>
                    <span className={`chip status-${swap.status}`}>{swap.status}</span>{" "}
                    {waiting && <span className="hint" role="status">Waiting for the server…</span>}
                  </div>
                </div>
                {swap.status === "open" && !waiting && (
                  <SwapActions id={id} incoming={incoming} withdraw={outgoing || me.kind === "manager"}
                    fromName={fromName} toName={toName} shiftText={shiftText} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
