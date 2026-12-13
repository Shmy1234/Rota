import { Metrics } from "@/components/home/Metrics";
import { DemoButton } from "@/components/home/DemoButton";
import { UseCases } from "@/components/home/UseCases";
import { Sunrise } from "@/components/scenery/Sunrise";
import { readSchedule } from "@/server/runs/files";
import { useCases } from "@/server/runs/useCases";

export default function Home() {
  const week = readSchedule("schedule-35h-daily");
  const staff = week.people.filter((p) => p.kind === "staff").length;
  return (
    <>
      <section className="relative -mt-16 overflow-hidden">
        <Sunrise className="absolute inset-0 h-full" />
        <div className="relative mx-auto flex min-h-[86svh] max-w-6xl flex-col justify-center px-5 pb-40 pt-28">
          <p className="mb-4 font-medium text-accent">Offline shift scheduling with one verdict per claim</p>
          <h1 className="max-w-3xl font-display text-4xl leading-[1.08] sm:text-6xl">Two offline phones can claim the last shift. Only one gets it.</h1>
          <p className="mt-6 max-w-2xl text-lg text-ink-2">
            Rota keeps a durable log on every phone and lets one server ledger decide claims, swaps and publishing in arrival order.
            Explore a seeded cafe week of {week.shifts.length} shifts and {week.totals.slots} slots for {staff} staff, solved and raced with the real engine.
          </p>
          <div className="mt-8"><DemoButton /></div>
        </div>
      </section>
      <Metrics />
      <UseCases cases={useCases()} />
    </>
  );
}
