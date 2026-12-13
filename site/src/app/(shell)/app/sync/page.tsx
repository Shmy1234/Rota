import Link from "next/link";
import { RunPicker } from "@/components/runs/RunPicker";
import { listRuns } from "@/server/runs/store";

export const metadata = { title: "Offline sync demo" };

export default async function Sync() {
  const runs = await listRuns("sync");
  const fields = [{ name: "scene", label: "Scene", options: runs.map((r) => ({ value: r.id.replace(/^sync-/, ""), label: r.title + (r.id.endsWith("order-2") ? ", other order" : "") })) }];
  return (
    <>
      <h1 className="font-display text-3xl">Offline sync demo</h1>
      <p className="mb-6 mt-1 max-w-2xl text-ink-2">Phones queue actions while offline, then reconnect in a set order. The server ledger decides each action in arrival order and every phone ends with the same log.</p>
      <RunPicker fields={fields} base="/app/sync" pattern="sync-{scene}" exists={runs.map((r) => r.id)} />
      <h2 className="mb-3 mt-10 text-lg font-semibold">All scenes</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {runs.map((run) => (
          <li key={run.id}><Link href={`/app/sync/${run.id}`} className="block rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
            <p className="font-medium">{run.title}</p><p className="mt-1 font-mono text-xs text-ink-2">{run.id}</p>
          </Link></li>
        ))}
      </ul>
    </>
  );
}
