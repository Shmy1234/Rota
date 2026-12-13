export function Stat({ label, value, tone = "plain" }: { label: string; value: string; tone?: "plain" | "ok" | "bad" | "wait" }) {
  const tones = { plain: "border-line", ok: "border-ok bg-ok-soft", bad: "border-bad bg-bad-soft", wait: "border-wait bg-wait-soft" };
  return (
    <div className={`rounded-lg border px-4 py-3 ${tones[tone]}`}>
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-0.5 text-xl font-semibold">{value}</p>
    </div>
  );
}

export function Pill({ tone, children }: { tone: "ok" | "bad" | "wait" | "plain"; children: React.ReactNode }) {
  const tones = { ok: "bg-ok-soft text-ok", bad: "bg-bad-soft text-bad", wait: "bg-wait-soft text-wait", plain: "bg-surface-2 text-ink-2" };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}
