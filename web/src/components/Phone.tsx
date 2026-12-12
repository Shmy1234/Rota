import type { PhoneId, verdict } from "../demoScene";
import { reasonText } from "../format";

type Props = { name: string; id: PhoneId; shiftRole: string; shiftTime: string; result: ReturnType<typeof verdict> };

export function Phone({ name, id, result, shiftRole, shiftTime }: Props) {
  const { online, holder, outcome } = result;
  const status = outcome?.status ?? "open";
  return (
    <section className="demo-phone" data-status={status} data-phone={id} aria-labelledby={"phone-" + id}>
      <div className="phonehead">
        <h2 id={"phone-" + id}>{name}'s phone</h2>
        <span className="phone-signal"><span className={"dot " + (online ? "info" : "offline")} aria-hidden="true" />{online ? "Online" : "Offline"}</span>
      </div>
      <div className="phone-agenda">
        <p className="eyebrow">Shift agenda</p>
        <h3>{shiftRole}</h3>
        <p className="muted">{shiftTime}</p>
        <div className="phone-slot">
          <span className="muted">Confirmed assignment</span>
          <strong>{holder ?? "Open slot"}</strong>
        </div>
      </div>
      <div className="phone-outcome" key={status}>
        {status === "open" && <span className="muted">No claim yet</span>}
        {status === "pending" && <><strong>Pending</strong><span>Queued on this phone.</span></>}
        {status === "confirmed" && <><strong>Confirmed</strong><span>Confirmed by the server.</span></>}
        {status === "rejected" && outcome?.reason && (
          <><strong>Rejected</strong><span>{reasonText(outcome.reason)} <code>{outcome.reason}</code></span></>
        )}
      </div>
    </section>
  );
}
