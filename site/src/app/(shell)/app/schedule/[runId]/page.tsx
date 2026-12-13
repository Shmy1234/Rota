import { RolePanels } from "@/components/runs/RoleView";
import { RunHeader } from "@/components/runs/RunHeader";
import { RoleSwitch } from "@/components/runs/RoleSwitch";
import { WeekGrid } from "@/components/runs/WeekGrid";
import { requireViewer } from "@/server/auth/session";
import { loadSchedule } from "@/server/runs/load";
import { staffView } from "@/server/runs/views";

type Props = { params: Promise<{ runId: string }>; searchParams: Promise<{ as?: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: `Schedule ${(await params).runId}` };
}

export default async function SchedulePage({ params, searchParams }: Props) {
  const [{ runId }, { as = "manager" }, viewer] = await Promise.all([params, searchParams, requireViewer()]);
  const run = await loadSchedule(runId);
  const staff = as === "manager" ? undefined : staffView(run, as);
  return (
    <>
      <RunHeader eyebrow="Schedule" title={run.title} detail={`${run.settings.availabilityLabel}. Week of ${run.weekStart}.`} runId={run.id} isGuest={viewer.isGuest}
        back={{ href: "/app/schedule", label: "Schedule" }}>
        <RoleSwitch run={run} as={staff ? as : "manager"} />
        <RolePanels run={run} personId={staff ? as : undefined} />
      </RunHeader>
      <WeekGrid run={run} highlight={staff?.person.id} claimable={staff?.claimable} />
    </>
  );
}
