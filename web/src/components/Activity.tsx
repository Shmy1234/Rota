import { useState } from "react";
import { useApp, useSnapshot } from "../context";
import { describeOperation, reasonText } from "../format";

const DEFAULT_REJECTIONS = 5;

export function Activity({ standalone = false }: { standalone?: boolean }) {
  const { device, org } = useApp();
  const snap = useSnapshot(device);
  const [showAll, setShowAll] = useState(false);
  const { pending, rejected, confirmed } = snap.view;
  const state = snap.view.local;
  const orderedRejected = [...rejected].reverse();
  const visibleRejected = showAll ? orderedRejected : orderedRejected.slice(0, DEFAULT_REJECTIONS);

  const Container = standalone ? "section" : "aside";
  return (
    <Container className={standalone ? "activity activity-full" : "activity"} aria-labelledby="activity-title">
      {standalone ? <h1 id="activity-title">Pending actions</h1> : <h2 id="activity-title">Sync activity</h2>}
      {snap.connection === "offline" && (
        <p className="banner" role="status" aria-live="polite">
          Offline mode is active. Edits are saved on this device and queued for sync.
        </p>
      )}
      {snap.error && (
        <p className="banner bad" role="alert">
          {snap.error}
          {snap.needsReset && (
            <>
              {" "}
              <button
                className="btn small"
                type="button"
                aria-label="Reset local replica storage and reload"
                onClick={() => { localStorage.clear(); location.reload(); }}
              >
                Reset this device
              </button>
            </>
          )}
        </p>
      )}
      <section aria-labelledby="pending-heading">
        <h3 id="pending-heading"><span>Waiting for the server</span><span className="mono">{pending.length}</span></h3>
        {pending.length === 0 ? (
          <p className="muted">Nothing waiting. Exclusive actions such as claims show up here until confirmed.</p>
        ) : (
          <ul className="plain" aria-live="polite">
            {pending.map((item) => (
              <li key={item.clientSeq} className="pendingrow">
                <span className="dot warn" aria-hidden="true" />
                <div>
                  <span>{describeOperation(item.type, item.payload, state, org)}</span>
                  <span className="muted">Pending <span className="mono">#{item.clientSeq}</span></span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="rejected-heading">
        <h3 id="rejected-heading"><span>Rejected</span><span className="mono">{rejected.length}</span></h3>
        {visibleRejected.length === 0 ? (
          <p className="muted">No rejected actions.</p>
        ) : (
          <>
            <ul className="plain" aria-live="polite">
              {visibleRejected.map((item) => (
                <li key={item.clientSeq} className="rejectedrow">
                  <span className="dot bad" aria-hidden="true" />
                  <div>
                    <span>{describeOperation(item.type, item.payload, confirmed, org)}</span>
                    <span className="muted">
                      {reasonText(item.reason)} <span className="mono">({item.reason})</span>
                    </span>
                    {item.reason === "capacity_full" && item.type === "claim_shift" && (
                      <a href="#/available">Browse other shifts</a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {orderedRejected.length > DEFAULT_REJECTIONS && (
              <button
                className="btn small"
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll((current) => !current)}
              >
                {showAll ? `Show recent ${DEFAULT_REJECTIONS}` : `Show all (${orderedRejected.length})`}
              </button>
            )}
          </>
        )}
      </section>
    </Container>
  );
}
