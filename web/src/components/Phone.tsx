import type { Device } from "../device";
import { useSnapshot } from "../context";
import { reasonText } from "../format";
import type { Org, Person } from "../types";
import { ShiftCard } from "./ShiftCard";
import { SyncBadge } from "./SyncBadge";

export function Phone({ device, person, org, shiftId }: { device: Device; person: Person; org: Org; shiftId: string }) {
  const snap = useSnapshot(device);
  const state = snap.view.local;
  const shift = state.shifts[shiftId];
  const outcome = snap.view.rejected.find((item) => item.payload.shiftId === shiftId);
  const holder = snap.view.confirmed.assignments.filter((a) => a.shiftId === shiftId);
  const confirmed = !outcome && holder.some((a) => a.personId === person.id);
  const headingId = `phone-${person.id}`;
  const stateClass = outcome ? "phone-bad" : confirmed ? "phone-ok" : "";

  return (
    <section className={`phone ${stateClass}`} aria-labelledby={headingId}>
      <div className="phonehead">
        <h2 id={headingId}>{person.name}'s phone</h2>
        <span className="mono muted" title="Device client id">{device.clientId.slice(-8)}</span>
      </div>
      <SyncBadge device={device} compact />
      {shift ? (
        <ShiftCard shiftId={shiftId} shift={shift} state={state} pending={snap.view.pending} me={person} org={org} device={device} compact />
      ) : (
        <p className="muted" role="status">Loading the schedule…</p>
      )}
      {outcome && (
        <p className="banner bad" role="status">
          Rejected: {reasonText(outcome.reason)} <span className="mono">({outcome.reason})</span>
        </p>
      )}
      {confirmed && <p className="banner ok" role="status">Confirmed by the server.</p>}
    </section>
  );
}
