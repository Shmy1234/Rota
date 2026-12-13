import { AvailabilityTable } from "@/components/runs/AvailabilityTable";
import { RunHeader } from "@/components/runs/RunHeader";
import { Stat } from "@/components/ui/Badge";
import { requireViewer } from "@/server/auth/session";
import { loadSchedule } from "@/server/runs/load";
import { hoursText, staffOf } from "@/server/runs/views";

type Props = { params: Promise<{ runId: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: `Availability ${(await params).runId}` };
}

export default async function AvailabilityPage({ params }: Props) {
  const [{ runId }, viewer] = await Promise.all([params, requireViewer()]);
  const run = await loadSchedule(runId);
  const staff = staffOf(run);
  const minutes = staff.map((p) => run.hours[p.id] ?? 0);
  return (
    <>
      <RunHeader eyebrow="Availability" title={run.title} detail={run.settings.availabilityLabel} runId={run.id} isGuest={viewer.isGuest}
        back={{ href: "/app/availability", label: "Availability" }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Weekly cap" value={`${run.settings.weeklyHours} h`} />
          <Stat label="Fewest hours held" value={hoursText(Math.min(...minutes))} />
          <Stat label="Most hours held" value={hoursText(Math.max(...minutes))} />
        </div>
      </RunHeader>
      <p className="mb-3 flex items-center gap-4 text-sm text-ink-2">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-ok-soft ring-1 ring-ok" />Available</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-accent" />Holds a shift</span>
      </p>
      <AvailabilityTable run={run} />
    </>
  );
}
