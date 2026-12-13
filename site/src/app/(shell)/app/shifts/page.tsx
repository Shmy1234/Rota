import { ScheduleIndex } from "@/components/runs/ScheduleIndex";

export const metadata = { title: "Shifts" };

export default function Shifts() {
  return <ScheduleIndex base="/app/shifts" title="Shifts" intro="Every shift in a week with its open slots, and the ledger's verdict for each person who tries to claim one." />;
}
