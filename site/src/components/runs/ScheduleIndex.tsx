import Link from "next/link";
import { listRuns } from "@/server/runs/store";
import type { ScheduleRun } from "@/server/runs/types";
import { RunPicker } from "./RunPicker";

const FIELDS = [
  { name: "hours", label: "Weekly hours cap", options: ["35", "30", "40"].map((h) => ({ value: h, label: `${h} hours` })) },
  { name: "availability", label: "Availability", options: [{ value: "daily", label: "Everyone, all day" }, { value: "split", label: "Early and late crews" }] },
];

export async function ScheduleIndex({ base, title, intro }: { base: string; title: string; intro: string }) {
  const runs = await listRuns("schedule");
  return (
    <>
      <h1 className="font-display text-3xl">{title}</h1>
      <p className="mb-6 mt-1 max-w-2xl text-ink-2">{intro}</p>
      <RunPicker fields={FIELDS} base={base} pattern="schedule-{hours}h-{availability}" exists={runs.map((r) => r.id)} />
      <h2 className="mb-3 mt-10 text-lg font-semibold">All schedule runs</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {runs.map((run) => {
          const settings = run.settings as ScheduleRun["settings"];
          return (
            <li key={run.id}>
              <Link href={`${base}/${run.id}`} className="block rounded-lg border border-line bg-surface p-4 transition hover:-translate-y-px hover:border-line-strong motion-reduce:transform-none">
                <p className="font-medium">{run.title}</p>
                <p className="mt-1 text-sm text-ink-2">{settings.availabilityLabel}</p>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
