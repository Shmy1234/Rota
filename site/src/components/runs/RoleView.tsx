import type { ScheduleRun } from "@/server/runs/types";
import { ManagerPanel, StaffPanel } from "./RolePanels";

export function RolePanels({ run, personId }: { run: ScheduleRun; personId?: string }) {
  return personId ? <StaffPanel run={run} personId={personId} /> : <ManagerPanel run={run} />;
}
