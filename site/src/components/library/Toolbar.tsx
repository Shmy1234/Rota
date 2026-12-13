"use client";

import Link from "next/link";
import type { LibraryFolder } from "@/server/library/queries";

type Props = {
  crumbs: LibraryFolder[]; view: "grid" | "list"; setView: (v: "grid" | "list") => void; readOnly: boolean; selectedCount: number;
  onNewFolder: () => void; onDropInto: (target: string | null) => void; onDelete: () => void; moveTargets: LibraryFolder[]; onMove: (target: string | null) => void;
};

export function Toolbar({ crumbs, view, setView, readOnly, selectedCount, onNewFolder, onDropInto, onDelete, moveTargets, onMove }: Props) {
  const drop = (target: string | null) => readOnly ? {} : {
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); onDropInto(target); },
  };
  const button = "min-h-10 rounded-lg border border-line-strong px-3 text-sm hover:bg-surface-2 disabled:opacity-40";
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm">
        <Link href="/app/library" {...drop(null)} className="rounded px-1.5 py-1 hover:bg-surface-2">Library</Link>
        {crumbs.map((c, i) => (
          <span key={c.id} className="flex items-center gap-1">/
            <Link href={`/app/library/${c.id}`} {...drop(c.id)} aria-current={i === crumbs.length - 1 ? "page" : undefined} className="rounded px-1.5 py-1 hover:bg-surface-2">{c.name}</Link>
          </span>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        {readOnly ? null : (
          <>
            <button type="button" className={button} onClick={onNewFolder}>New folder</button>
            <label className="sr-only" htmlFor="move-to">Move selected to</label>
            <select id="move-to" disabled={selectedCount === 0} value="" onChange={(e) => onMove(e.target.value === "root" ? null : e.target.value)} className={`${button} bg-surface`}>
              <option value="" disabled>Move {selectedCount || ""} to</option>
              <option value="root">Library</option>
              {moveTargets.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <button type="button" className={button} disabled={selectedCount === 0} onClick={onDelete}>Delete</button>
          </>
        )}
        <div role="group" aria-label="View" className="flex rounded-lg border border-line-strong">
          {(["grid", "list"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-10 px-3 text-sm capitalize ${view === v ? "bg-accent-soft text-accent" : ""}`}>{v}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
