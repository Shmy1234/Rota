export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <path d="M6 20a10 10 0 0 1 20 0z" fill="var(--sun)" />
      <rect x="3" y="22" width="8" height="3" rx="1.5" fill="var(--accent)" />
      <rect x="12" y="22" width="8" height="3" rx="1.5" fill="var(--text)" />
      <rect x="21" y="22" width="8" height="3" rx="1.5" fill="var(--accent)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark />
      <span className="font-display text-xl leading-none tracking-tight">Rota</span>
    </span>
  );
}
