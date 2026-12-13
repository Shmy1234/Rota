import Link from "next/link";
import { RunHeader } from "@/components/runs/RunHeader";
import { Stat } from "@/components/ui/Badge";
import { ShiftList } from "@/components/runs/ShiftList";
import { requireViewer } from "@/server/auth/session";
import { loadSchedule } from "@/server/runs/load";
import { countBy, reasonText } from "@/server/runs/views";

type Props = { params: Promise<{ runId: string }>; searchParams: Promise<{ shift?: string; filter?: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: `Shifts ${(await params).runId}` };
}

export default async function ShiftsPage({ params, searchParams }: Props) {
  const [{ runId }, query, viewer] = await Promise.all([params, searchParams, requireViewer()]);
  const run = await loadSchedule(runId);
  const filter = query.filter === "open" ? "open" : "all";
  const reasons = Object.entries(countBy(run.claims.filter((c) => c.outcome === "rejected"), (c) => c.reason ?? "unknown")).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <RunHeader eyebrow="Shifts" title={run.title} detail={`${run.shifts.length} shifts, ${run.totals.open} open slots, ${run.claims.length} claim checks.`} runId={run.id}
        isGuest={viewer.isGuest} back={{ href: "/app/shifts", label: "Shifts" }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Open slots" value={String(run.totals.open)} tone={run.totals.open > 0 ? "wait" : "ok"} />
          <Stat label="Claims the ledger would confirm" value={String(run.claims.filter((c) => c.outcome === "confirmed").length)} tone="ok" />
          <Stat label="Most common refusal" value={reasons[0] ? `${reasonText(reasons[0][0])} (${reasons[0][1]})` : "None"} />
        </div>
      </RunHeader>
      <div className="mb-3 flex gap-2 text-sm" role="group" aria-label="Filter shifts">
        {(["all", "open"] as const).map((f) => (
          <Link key={f} href={f === "open" ? "?filter=open" : "?"} aria-current={filter === f ? "true" : undefined}
            className={`min-h-9 rounded-full border px-3 py-1.5 ${filter === f ? "border-accent bg-accent-soft text-accent" : "border-line-strong"}`}>{f === "all" ? "All shifts" : "Open only"}</Link>
        ))}
      </div>
      <ShiftList run={run} selected={query.shift} filter={filter} />
    </>
  );
}
