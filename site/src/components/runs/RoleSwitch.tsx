import Link from "next/link";
import type { ScheduleRun } from "@/server/runs/types";

export function RoleSwitch({ run, as }: { run: ScheduleRun; as: string }) {
  const manager = run.people.find((p) => p.kind === "manager")!;
  const staff = run.people.filter((p) => p.kind === "staff").slice(0, 4);
  const options = [{ id: "manager", label: `${manager.name}, manager` }, ...staff.map((p) => ({ id: p.id, label: `${p.name}, staff` }))];
  return (
    <nav aria-label="View as" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-ink-2">View as</span>
      {options.map((o) => (
        <Link key={o.id} href={`?as=${o.id}`} aria-current={as === o.id ? "true" : undefined} scroll={false}
          className={`min-h-9 rounded-full border px-3 py-1.5 ${as === o.id ? "border-accent bg-accent-soft font-medium text-accent" : "border-line-strong hover:bg-surface-2"}`}>{o.label}</Link>
      ))}
    </nav>
  );
}
