import { Metrics } from "@/components/home/Metrics";
import Link from "next/link";
import { Icon } from "@/components/shell/Icon";
import { NAV } from "@/components/shell/nav";
import { RecentStrip } from "@/components/library/RecentStrip";
import { Sunrise } from "@/components/scenery/Sunrise";
import { requireViewer } from "@/server/auth/session";
import { recentItems, workspaceItems } from "@/server/library/queries";
import { readSchedule } from "@/server/runs/files";

const BLURBS: Record<string, string> = {
  "/app/schedule": "Solve a week and view it as manager or staff.",
  "/app/shifts": "Open slots and the ledger's verdict for each claim.",
  "/app/availability": "Windows, held shifts and hours against the cap.",
  "/app/sync": "Phones reconnect in order; one ledger decides.",
};

export default async function Dashboard() {
  const viewer = await requireViewer();
  const [recent, all] = await Promise.all([recentItems(viewer.workspace.id, 6), workspaceItems(viewer.workspace.id)]);
  const week = readSchedule("schedule-35h-daily");
  return (
    <>
      <section className="mb-8 grid overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-[1fr_1.15fr]">
        <Sunrise still intro rise={1} className="h-36 md:order-2 md:h-full md:min-h-52" />
        <div className="flex flex-col justify-center px-6 py-7">
          <h1 className="font-display text-3xl">{viewer.isGuest ? "Welcome to the demo" : `Good to see you, ${viewer.user.name.split(" ")[0]}`}</h1>
          <p className="mt-2 max-w-xl text-ink-2">{all.length} runs in your library. The seeded week has {week.shifts.length} shifts across {week.totals.slots} slots.</p>
        </div>
      </section>
      <Metrics compact />
      <RecentStrip items={recent.length ? recent : all.slice(0, 6)} title={recent.length ? "Recently opened" : "In your library"} />
      <h2 className="mb-3 text-lg font-semibold">Features</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {NAV.filter((n) => BLURBS[n.href]).map((n) => (
          <li key={n.href}>
            <Link href={n.href} className="group flex gap-3 rounded-lg border border-line bg-surface p-4 transition hover:-translate-y-px hover:border-line-strong motion-reduce:transform-none">
              <span className="text-accent transition-transform group-hover:translate-x-0.5"><Icon name={n.icon} /></span>
              <span><span className="block font-medium">{n.label}</span><span className="text-sm text-ink-2">{BLURBS[n.href]}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
