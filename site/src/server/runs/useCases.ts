import { readSchedule, readSync } from "./files";
import { syncOutcome } from "./views";

export type UseCase = { id: string; title: string; outcome: string; image: string; href: string };

const names = (ops: { name: string }[]) => ops.map((o) => o.name).join(", ").replace(/, ([^,]*)$/, " and $1");

export function useCases(): UseCase[] {
  const race = readSync("sync-race-4-phones-order-1");
  const raceResult = syncOutcome(race);
  const full = readSchedule("schedule-35h-daily");
  const tight = readSchedule("schedule-30h-daily");
  const swap = readSync("sync-swap-accept-first");
  const swapResult = syncOutcome(swap);
  return [
    { id: race.id, title: "Four phones, one close slot", image: "/use-cases/race.png", href: `/app/sync/${race.id}`,
      outcome: `${names(raceResult.confirmed)} reconnected first and was confirmed. ${names(raceResult.rejected)} were rejected with capacity_full.` },
    { id: full.id, title: "Generate the week", image: "/use-cases/schedule.png", href: `/app/schedule/${full.id}`,
      outcome: `Under a ${full.settings.weeklyHours}-hour cap the solver filled ${full.totals.filled} of ${full.totals.slots} slots, with late shifts spread within ${full.solver.metrics.undesirableSpread} per person.` },
    { id: tight.id, title: "When the cap is too tight", image: "/use-cases/shifts.png", href: `/app/shifts/${tight.id}`,
      outcome: `Under a ${tight.settings.weeklyHours}-hour cap no full week exists. The solver returns ${tight.solver.status} and ${tight.totals.open} slots stay open for claims.` },
    { id: swap.id, title: "A swap accepted and withdrawn offline", image: "/use-cases/swap.png", href: `/app/sync/${swap.id}`,
      outcome: `${names(swapResult.confirmed)}'s action reached the ledger first and was confirmed. The other was rejected with ${swapResult.rejected[0]?.reason}.` },
  ];
}
