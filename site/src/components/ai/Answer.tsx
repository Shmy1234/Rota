import Link from "next/link";
import { Fragment } from "react";

const TOKEN = /\[(shift|seq):([A-Za-z0-9_-]+)\]/g;

export function citationHref(kind: string, id: string, runId?: string, runKind?: "schedule" | "sync") {
  if (!runId) return undefined;
  const resolved = runKind ?? (runId.startsWith("sync-") ? "sync" : "schedule");
  if (kind === "shift") {
    return resolved === "sync"
      ? `/app/sync/${runId}?shift=${encodeURIComponent(id)}`
      : `/app/shifts/${runId}?shift=${encodeURIComponent(id)}`;
  }
  return `/app/sync/${runId}?seq=${encodeURIComponent(id)}`;
}

function Line({ text, runId, runKind }: { text: string; runId?: string; runKind?: "schedule" | "sync" }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    parts.push(text.slice(last, match.index));
    const href = citationHref(match[1], match[2], runId, runKind);
    const label = match[1] === "shift" ? match[2] : `ledger #${match[2]}`;
    parts.push(href
      ? <Link key={match.index} href={href} className="rounded bg-accent-soft px-1 font-mono text-[0.85em] text-accent underline-offset-2 hover:underline">{label}</Link>
      : <code key={match.index} className="font-mono text-[0.85em]">{label}</code>);
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export function Answer({ text, runId, runKind }: { text: string; runId?: string; runKind?: "schedule" | "sync" }) {
  return (
    <div className="flex flex-col gap-1.5 leading-relaxed">
      {text.split("\n").map((line, index) => (
        <Fragment key={index}>
          {line.startsWith("- ") ? <p className="pl-4 -indent-3">&bull; <Line text={line.slice(2)} runId={runId} runKind={runKind} /></p>
            : line.trim() === "" ? <span className="h-1" /> : <p><Line text={line} runId={runId} runKind={runKind} /></p>}
        </Fragment>
      ))}
    </div>
  );
}
