import { desc } from "drizzle-orm";
import { db, schema } from "@/server/db";

export async function AdminPanel() {
  const [resets, usage] = await Promise.all([
    db.select().from(schema.guestResets).orderBy(desc(schema.guestResets.at)).limit(7),
    db.select().from(schema.aiUsage).orderBy(desc(schema.aiUsage.day), desc(schema.aiUsage.count)).limit(12),
  ]);
  return (
    <section aria-labelledby="admin" className="rounded-xl border border-line bg-surface p-5">
      <h2 id="admin" className="text-lg font-semibold">Admin</h2>
      <h3 className="mt-4 text-sm font-semibold">Guest resets</h3>
      <ul className="mt-2 text-sm text-ink-2">{resets.length ? resets.map((r) => <li key={r.id}>{r.at.toISOString().slice(0, 16).replace("T", " ")} UTC</li>) : <li>No resets yet.</li>}</ul>
      <h3 className="mt-4 text-sm font-semibold">Copilot usage</h3>
      <table className="mt-2 w-full text-left text-sm">
        <thead><tr><th scope="col" className="py-1 font-medium">Day</th><th scope="col" className="font-medium">Subject</th><th scope="col" className="font-medium">Questions</th></tr></thead>
        <tbody>{usage.map((u) => <tr key={`${u.subject}-${u.day}`} className="border-t border-line"><td className="py-1">{u.day}</td><td className="font-mono text-xs">{u.subject.replace(/^user:(.{6}).*/, "user:$1")}</td><td>{u.count}</td></tr>)}</tbody>
      </table>
    </section>
  );
}
