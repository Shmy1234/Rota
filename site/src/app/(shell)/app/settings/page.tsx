import { eq } from "drizzle-orm";
import { AdminPanel } from "@/components/settings/AdminPanel";
import { LinkProvider, SignOut, ThemeChoice } from "@/components/settings/SettingsClient";
import { dailyLimit, usageOf } from "@/server/ai/limits";
import { requireViewer } from "@/server/auth/session";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";

export const metadata = { title: "Settings" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-line bg-surface p-5"><h2 className="mb-3 text-lg font-semibold">{title}</h2>{children}</section>;
}

export default async function Settings() {
  const viewer = await requireViewer();
  const [accounts, used] = await Promise.all([
    db.select({ providerId: schema.account.providerId }).from(schema.account).where(eq(schema.account.userId, viewer.user.id)),
    usageOf(viewer.isGuest ? "guest" : `user:${viewer.user.id}`),
  ]);
  const limit = dailyLimit(viewer.isGuest);
  const linked = new Set(accounts.map((a) => a.providerId));
  const linkable = (["github", "google"] as const).filter((p) => env[p] && !linked.has(p));
  const isAdmin = !viewer.isGuest && env.adminEmail !== undefined && viewer.user.email === env.adminEmail;
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="font-display text-3xl">Settings</h1>
      <Section title="Profile">
        <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm"><dt className="text-ink-2">Name</dt><dd>{viewer.isGuest ? "Guest" : viewer.user.name}</dd><dt className="text-ink-2">Email</dt><dd>{viewer.user.email}</dd></dl>
        <div className="mt-4"><SignOut /></div>
      </Section>
      <Section title="Linked accounts">
        <p className="text-sm text-ink-2">{[...linked].map((p) => (p === "credential" ? "Email and password" : p)).join(", ") || "None"}</p>
        {linkable.length && !viewer.isGuest ? <div className="mt-3 flex gap-2">{linkable.map((p) => <LinkProvider key={p} provider={p} />)}</div> : null}
      </Section>
      <Section title="Theme"><ThemeChoice /></Section>
      <Section title="Usage">
        <p className="text-sm"><span className="font-semibold">{Math.max(limit - used, 0)}</span> of {limit} copilot questions left today{viewer.isGuest ? ", shared by everyone using the demo" : ""}. The count resets at midnight UTC.</p>
      </Section>
      {isAdmin ? <AdminPanel /> : null}
    </div>
  );
}
