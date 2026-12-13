"use client";

import Link from "next/link";
import { useState } from "react";
import { type Entry, entryId, entryName, itemHref } from "./types";

type Props = {
  entry: Entry; view: "grid" | "list"; selected: boolean; focused: boolean; readOnly: boolean; renaming: boolean;
  onSelect: (additive: boolean) => void; onDropInto: (target: string) => void; onRename: (name: string | null) => void; onStar: () => void;
};

function Glyph({ entry }: { entry: Entry }) {
  const folder = entry.type === "folder";
  return (
    <svg viewBox="0 0 24 24" className={`size-6 shrink-0 ${folder ? "text-wait" : "text-accent"}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d={folder ? "M3 6h7l2 2h9v11H3z" : entry.item.kind === "sync" ? "M5 9a7 7 0 0 1 12-3l2 2M19 15a7 7 0 0 1-12 3l-2-2" : "M4 6h16v14H4zM4 10h16M9 4v4M15 4v4"} />
    </svg>
  );
}

function RenameField({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input autoFocus value={value} aria-label="New name" maxLength={80} onChange={(e) => setValue(e.target.value)} onBlur={() => onDone(value.trim() || null)}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") onDone(value.trim() || null); if (e.key === "Escape") onDone(null); }}
      className="min-h-9 w-full rounded border border-accent bg-surface px-2 text-sm" />
  );
}

export function EntryView({ entry, view, selected, focused, readOnly, renaming, onSelect, onDropInto, onRename, onStar }: Props) {
  const [over, setOver] = useState(false);
  const id = entryId(entry);
  const href = entry.type === "folder" ? `/app/library/${entry.folder.id}` : itemHref(entry.item);
  const dropProps = entry.type === "folder" && !readOnly ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); onDropInto(entry.folder.id); },
  } : {};
  const shell = view === "grid" ? "flex-col items-start p-4 min-h-32" : "items-center px-3 py-2";
  const tone = over ? "border-accent bg-accent-soft" : selected ? "border-accent bg-accent-soft/60" : "border-line bg-surface hover:border-line-strong";
  return (
    <li id={id} data-selected={selected ? "true" : undefined} draggable={!readOnly} {...dropProps}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", id); if (!selected) onSelect(false); }}
      onClick={(e) => onSelect(e.ctrlKey || e.metaKey || e.shiftKey)}
      className={`group relative flex gap-3 rounded-lg border transition-colors ${shell} ${tone} ${focused ? "ring-2 ring-accent ring-offset-2 ring-offset-bg" : ""}`}>
      <Glyph entry={entry} />
      <div className="min-w-0 flex-1">
        {renaming ? <RenameField initial={entryName(entry)} onDone={onRename} /> : (
          <Link href={href} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:underline">{entryName(entry)}</Link>
        )}
        <p className="truncate text-xs text-ink-2">{entry.type === "folder" ? "Folder" : `${entry.item.kind === "sync" ? "Sync scene" : "Schedule"} · ${entry.item.runId}`}</p>
      </div>
      {entry.type === "item" ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); onStar(); }} aria-label={entry.item.starred ? "Unstar" : "Star"} aria-pressed={entry.item.starred}
          className={`grid size-8 place-items-center rounded ${entry.item.starred ? "text-wait" : "text-ink-2 opacity-60 group-hover:opacity-100"} ${view === "grid" ? "absolute right-2 top-2" : ""}`}>
          <svg viewBox="0 0 24 24" className="size-4" fill={entry.item.starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
        </button>
      ) : null}
    </li>
  );
}
