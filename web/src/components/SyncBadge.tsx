import { useEffect, useState } from "react";
import type { Device } from "../device";
import { useSnapshot } from "../context";

function ago(at: number | undefined, now: number): string {
  if (at === undefined) return "not synced yet";
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 5) return "synced just now";
  if (seconds < 60) return `synced ${seconds} s ago`;
  return `synced ${Math.floor(seconds / 60)} m ago`;
}

export function SyncBadge({ device, compact = false }: { device: Device; compact?: boolean }) {
  const snap = useSnapshot(device);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const waiting = snap.view.pending.length;
  const offline = snap.connection === "offline";
  const kind = offline ? "offline" : snap.error ? "bad" : "info";
  const label = offline
    ? "Offline"
    : snap.connection === "unreachable"
      ? "Server unreachable"
      : snap.syncing
        ? "Syncing…"
        : "Online";

  return (
    <div className="syncbadge" data-connection={snap.connection} aria-label="Sync status">
      <span className="sync-readout" role="status" aria-live="polite" aria-atomic="true">
        <span className={`dot ${kind}`} aria-hidden="true" />
        <strong>{label}</strong>
        <span className={`chip mono ${waiting > 0 ? "warnchip" : ""}`} title="Exclusive actions waiting for the server">
          {waiting} pending
        </span>
      </span>
      {!compact && <span className="muted sync-detail">{offline ? "Demo offline mode. Changes save on this device." : ago(snap.lastSyncAt, now)}</span>}
      {!compact && (
        <button
          className="btn small"
          type="button"
          disabled={offline || snap.syncing}
          onClick={() => void device.sync()}
          aria-label="Sync with server now"
        >
          Sync
        </button>
      )}
      <button
        className="btn small"
        type="button"
        aria-pressed={offline}
        aria-label={offline ? "Go online and sync pending actions" : "Simulate offline mode"}
        onClick={() => device.setOnline(offline)}
      >
        {offline ? "Go online" : compact ? "Go offline" : "Simulate offline"}
      </button>
    </div>
  );
}
