import type { Metadata } from "next";
import { ShellFrame } from "@/components/shell/ShellFrame";
import { dailyLimit, usageOf } from "@/server/ai/limits";
import { requireViewer } from "@/server/auth/session";
import { listRuns } from "@/server/runs/store";

export const metadata: Metadata = { title: { template: "%s | Rota", default: "Dashboard | Rota" }, robots: { index: false } };

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const [runs, used] = await Promise.all([listRuns(), usageOf(viewer.isGuest ? "guest" : `user:${viewer.user.id}`)]);
  return (
    <ShellFrame runs={runs} usage={{ used, limit: dailyLimit(viewer.isGuest) }} name={viewer.isGuest ? "Guest" : viewer.user.name} isGuest={viewer.isGuest}>
      {children}
    </ShellFrame>
  );
}
