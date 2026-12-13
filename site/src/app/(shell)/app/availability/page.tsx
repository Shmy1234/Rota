import { ScheduleIndex } from "@/components/runs/ScheduleIndex";

export const metadata = { title: "Availability" };

export default function Availability() {
  return <ScheduleIndex base="/app/availability" title="Availability" intro="Each person's availability windows next to the hours they hold and their weekly cap." />;
}
