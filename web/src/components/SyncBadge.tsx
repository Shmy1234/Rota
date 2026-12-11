import { useEffect, useState } from "react";
import type { Device } from "../device";
import { useSnapshot } from "../context";

function ago(at: number | undefined, now: number): string {
  if (at === undefined) return "not synced yet";
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 5 ? "synced just now" : `synced ${seconds} s ago`;
}

export function SyncBadge({ device, compact = false }: { device: Device; compact?: boolean }) {
  const snap = useSnapshot(device);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const waiting = snap.view.pending.length;
  const kind = snap.connection === "online" ? (snap.error ? "bad" : "ok") : "warn";
  const label =
    snap.connection === "offline" ? "Offline" : snap.connection === "unreachable" ? "Server unreachable"
    : snap.syncing ? "Syncing…" : "Online";
  return (
    <div className="syncbadge" role="status" aria-live="polite">
      <span className={`dot ${kind}`} aria-hidden="true" />
      <strong>{label}</strong>
      {!compact && snap.connection !== "offline" && <span className="muted">{ago(snap.lastSyncAt, now)}</span>}
      <span className="chip mono" title="Exclusive actions waiting for the server">
        {waiting} pending
      </span>
      <button className="btn small" onClick={() => device.setOnline(snap.connection === "offline")}>
        {snap.connection === "offline" ? "Go online" : "Go offline"}
      </button>
    </div>
  );
}
