import Link from "next/link";
import { SaveRun } from "./SaveRun";

type Props = { eyebrow: string; title: string; detail: string; runId: string; isGuest: boolean; back: { href: string; label: string }; children?: React.ReactNode };

export function RunHeader({ eyebrow, title, detail, runId, isGuest, back, children }: Props) {
  return (
    <header className="mb-6 flex flex-col gap-4">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-2"><Link href={back.href} className="hover:underline">{back.label}</Link> / <span aria-current="page">{title}</span></nav>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-accent">{eyebrow}</p>
          <h1 className="font-display text-3xl">{title}</h1>
          <p className="mt-1 text-ink-2">{detail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/app/ask?run=${runId}`} className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-accent hover:bg-accent-soft">Ask the copilot</Link>
          <SaveRun runId={runId} title={title} isGuest={isGuest} />
        </div>
      </div>
      {children}
    </header>
  );
}
