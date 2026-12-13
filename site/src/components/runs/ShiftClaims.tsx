import type { ScheduleRun } from "@/server/runs/types";
import { reasonText } from "@/server/runs/views";
import { Pill } from "../ui/Badge";

export function ShiftClaims({ run, shiftId }: { run: ScheduleRun; shiftId: string }) {
  const claims = run.claims.filter((c) => c.shiftId === shiftId);
  const names = new Map(run.people.map((p) => [p.id, p.name]));
  if (claims.length === 0) return <p className="px-4 pb-4 text-sm text-ink-2">This shift is full, so the ledger takes no claims for it.</p>;
  return (
    <div className="px-4 pb-4">
      <p className="mb-2 text-sm text-ink-2">If each person claimed this slot right now, the ledger would answer:</p>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {claims.map((c) => (
          <li key={c.personId} className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm">
            <span>{names.get(c.personId)}</span>
            {c.outcome === "confirmed" ? <Pill tone="ok">Confirmed</Pill> : <Pill tone="bad">{reasonText(c.reason)}</Pill>}
          </li>
        ))}
      </ul>
    </div>
  );
}
