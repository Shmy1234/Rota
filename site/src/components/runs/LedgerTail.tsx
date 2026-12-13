import type { SyncRun } from "@/server/runs/types";

export function LedgerTail({ run, seq }: { run: SyncRun; seq?: number }) {
  const names = new Map(run.frames[0].phones.map((p) => [p.personId, p.name]));
  const entries = run.ledger.slice(-8);
  return (
    <section aria-labelledby="ledger" className="mt-8">
      <h2 id="ledger" className="mb-3 text-lg font-semibold">Last entries in the server ledger</h2>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface font-mono text-sm">
        {entries.map((e) => (
          <li key={e.seq} id={`seq-${e.seq}`} className={`flex flex-wrap gap-x-4 px-4 py-2 ${e.seq === seq ? "bg-accent-soft" : ""}`}>
            <span className="w-12 text-ink-2">#{e.seq}</span>
            <span className="w-32">{e.type}</span>
            <span className="w-16">{names.get(e.actorId) ?? e.actorId}</span>
            <span className="flex-1 truncate text-ink-2">{String(e.payload.shiftId ?? e.payload.swapId ?? "")}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-ink-2">Rejected actions never enter the ledger. Each phone hears its verdict and drops the action.</p>
    </section>
  );
}
