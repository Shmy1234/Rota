import { LedgerTail } from "@/components/runs/LedgerTail";
import { RunHeader } from "@/components/runs/RunHeader";
import { Stat } from "@/components/ui/Badge";
import { SyncReplay } from "@/components/runs/SyncReplay";
import { requireViewer } from "@/server/auth/session";
import { loadSync } from "@/server/runs/load";
import { reasonText, syncOutcome } from "@/server/runs/views";

type Props = { params: Promise<{ runId: string }>; searchParams: Promise<{ seq?: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: `Sync ${(await params).runId}` };
}

export default async function SyncPage({ params, searchParams }: Props) {
  const [{ runId }, { seq }, viewer] = await Promise.all([params, searchParams, requireViewer()]);
  const run = await loadSync(runId);
  const outcome = syncOutcome(run);
  const names = new Map(run.frames[0].phones.map((p) => [p.personId, p.name]));
  return (
    <>
      <RunHeader eyebrow="Offline sync demo" title={run.title} detail={`Reconnect order: ${run.settings.reconnectOrder.map((id) => names.get(id)).join(", then ")}.`}
        runId={run.id} isGuest={viewer.isGuest} back={{ href: "/app/sync", label: "Offline sync demo" }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Confirmed" value={outcome.confirmed.map((o) => o.name).join(", ") || "None"} tone="ok" />
          <Stat label="Rejected" value={String(outcome.rejected.length)} tone={outcome.rejected.length ? "bad" : "plain"} />
          <Stat label="Reason" value={[...new Set(outcome.rejected.map((o) => reasonText(o.reason)))].join(", ") || "None"} />
        </div>
      </RunHeader>
      <SyncReplay run={run} />
      <LedgerTail run={run} seq={seq ? Number(seq) : undefined} />
    </>
  );
}
