import { ScheduleIndex } from "@/components/runs/ScheduleIndex";

export const metadata = { title: "Schedule" };

export default function Schedule() {
  return <ScheduleIndex base="/app/schedule" title="Schedule" intro="Generate a week with the CP-SAT solver under different caps and availability, then view it as the manager or as a member of staff." />;
}
