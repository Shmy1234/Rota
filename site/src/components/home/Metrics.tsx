const METRICS = [
  { value: "200", label: "randomized offline histories converge with no lost edit" },
  { value: "14 / 14", label: "engine acceptance tests passing" },
  { value: "125 / 125", label: "unit, server and web tests passing" },
  { value: "0 / 28", label: "axe or overflow failures in the original web client, 28 checks" },
];

export function Metrics({ compact = false }: { compact?: boolean }) {
  return (
    <section aria-label="Verified results" className={compact ? "mb-8" : "mx-auto max-w-6xl px-5 py-12"}>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {METRICS.map((m) => (
          <div key={m.label} className="rounded-2xl border border-line p-4">
            <dt className="text-sm text-ink-2">{m.label}</dt>
            <dd className="mt-1 font-display text-3xl">{m.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ink-2">Measured locally. The convergence and acceptance results use seeded simulated histories; see the README for commands.</p>
    </section>
  );
}
