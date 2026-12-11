import { useApp, useSnapshot } from "../context";
import { describeOperation, reasonText } from "../format";

export function Activity() {
  const { device, org } = useApp();
  const snap = useSnapshot(device);
  const { pending, rejected, confirmed } = snap.view;
  const state = snap.view.local;
  const recent = rejected.slice(-5).reverse();
  return (
    <aside className="panel activity" aria-label="Sync activity">
      <h2>Sync activity</h2>
      {snap.error && (
        <p className="banner bad" role="alert">
          {snap.error}
          {snap.needsReset && (
            <>
              {" "}
              <button className="btn small" onClick={() => { localStorage.clear(); location.reload(); }}>
                Reset this device
              </button>
            </>
          )}
        </p>
      )}
      <h3>Waiting for the server ({pending.length})</h3>
      {pending.length === 0 ? (
        <p className="muted">Nothing waiting. Exclusive actions such as claims show up here until confirmed.</p>
      ) : (
        <ul className="plain">
          {pending.map((item) => (
            <li key={item.clientSeq} className="pendingrow">
              <span className="dot warn" aria-hidden="true" /> {describeOperation(item.type, item.payload, state, org)}
              <span className="muted"> · pending</span>
            </li>
          ))}
        </ul>
      )}
      <h3>Rejected ({rejected.length})</h3>
      {recent.length === 0 ? (
        <p className="muted">No rejected actions.</p>
      ) : (
        <ul className="plain">
          {recent.map((item) => (
            <li key={item.clientSeq} className="rejectedrow">
              <span className="dot bad" aria-hidden="true" /> {describeOperation(item.type, item.payload, confirmed, org)}
              <div className="muted">{reasonText(item.reason)} <span className="mono">({item.reason})</span></div>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
