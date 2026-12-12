import { useState } from "react";
import { generate, type ProposalResult } from "../api";
import { useApp, useSnapshot } from "../context";
import { nameOf, shiftLabel } from "../format";

export function Proposal({ weekStart }: { weekStart: string }) {
  const { token, device, org } = useApp();
  const { view, connection, syncing } = useSnapshot(device);
  const [proposal, setProposal] = useState<ProposalResult>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [seq, setSeq] = useState<number>();
  const outcome = seq === undefined ? undefined : device.status(seq);
  const disabled = busy || syncing || connection !== "online" || view.pending.length > 0;

  async function review() {
    setBusy(true);
    setSeq(undefined);
    setMessage("Checking coverage and rest periods...");
    setProposal(undefined);
    try {
      const result = await generate(token, weekStart);
      if (result.status === "infeasible") setMessage("No full schedule fits. Check availability, roles and hour limits.");
      else if (result.status === "unknown") setMessage("Time limit reached. Try again or adjust coverage.");
      else {
        setProposal(result);
        setMessage("");
      }
    } catch {
      setMessage("Could not generate this week. Check the connection and try again.");
    } finally { setBusy(false); }
  }

  async function publish() {
    if (!proposal) return;
    setBusy(true);
    try {
      setSeq(await device.submit({ type: "publish_assignments", payload: { assignments: proposal.assignments } }));
      setProposal(undefined);
    } catch { setMessage("Could not queue this proposal. Try again."); }
    finally { setBusy(false); }
  }

  return <section aria-label="Weekly proposal">
    <button className="btn small" disabled={disabled} onClick={review}>Generate schedule</button>
    <span role="status"> {outcome ? (outcome.status === "rejected" ?
      "Rejected (" + outcome.reason + "). Generate again." : "Publication " + outcome.status) : message}</span>
    {proposal && <>
      <p>{proposal.assignments.length} slots covered including existing assignments.
        Late shift spread {proposal.metrics.undesirableSpread}.
        Preferences met {proposal.metrics.preferSatisfied}/{proposal.metrics.preferTotal}.
        Avoids violated {proposal.metrics.avoidViolated}.</p>
      <details open><summary>Review proposed assignments</summary>
        <ul>{proposal.assignments.map(({ shiftId, personId }) => {
          const shift = view.confirmed.shifts[shiftId];
          return <li key={shiftId + "/" + personId}>{shift ? shiftLabel(shift) : shiftId} · {nameOf(org, personId)}</li>;
        })}</ul>
      </details>
      <button className="btn" disabled={disabled} onClick={publish}>Publish week</button>
      <button className="btn small" disabled={busy} onClick={() => setProposal(undefined)}>Discard</button>
    </>}
  </section>;
}
