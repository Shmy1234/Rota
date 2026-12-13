"use client";

import { useState, useSyncExternalStore } from "react";
import type { LibraryFolder, LibraryItem } from "@/server/library/queries";
import { EntryView } from "./EntryView";
import { Toast } from "./Toast";
import { Toolbar } from "./Toolbar";
import { type Entry, entryId, itemHref } from "./types";
import { useLibrary, useLibraryActions } from "./useLibrary";
import { useKeyboard } from "./useKeyboard";

type Props = { folders: LibraryFolder[]; items: LibraryItem[]; current: string | null; crumbs: LibraryFolder[]; readOnly: boolean };

const VIEW_KEY = "rota-library-view";
const viewListeners = new Set<() => void>();
const readView = () => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid");
const subscribeView = (fn: () => void) => (viewListeners.add(fn), () => viewListeners.delete(fn));
const writeView = (v: "grid" | "list") => { localStorage.setItem(VIEW_KEY, v); viewListeners.forEach((fn) => fn()); };

export function Library({ folders, items, current, crumbs, readOnly }: Props) {
  const view = useSyncExternalStore(subscribeView, readView, () => "grid" as const);
  const lib = useLibrary(folders, items, current);
  const actions = useLibraryActions(lib, current);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const ids = lib.entries.map(entryId);
  const select = (id: string, additive: boolean) => setSelected((s) => {
    if (!additive) return new Set([id]);
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const open = (entry: Entry) => lib.router.push(entry.type === "folder" ? `/app/library/${entry.folder.id}` : itemHref(entry.item));
  const keyboard = useKeyboard({ entries: lib.entries, view, readOnly, selected, setSelected, select, open,
    rename: (id) => setRenaming(id), trash: () => actions.trash([...selected]), star: (item) => actions.star(item) });
  const dropInto = (target: string | null) => { const moving = [...selected].filter((id) => id !== `f:${target}`); if (moving.length) actions.move(moving, target); setSelected(new Set()); };
  const newFolder = () => { const name = window.prompt("Folder name"); if (name?.trim()) actions.newFolder(name.trim()); };
  return (
    <>
      <Toolbar crumbs={crumbs} view={view} setView={writeView} readOnly={readOnly} selectedCount={selected.size} onNewFolder={newFolder}
        onDropInto={dropInto} onDelete={() => actions.trash([...selected])} moveTargets={folders.filter((f) => f.id !== current)} onMove={dropInto} />
      {lib.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong p-10 text-center text-ink-2">This folder is empty. Drag runs here, or save one from any feature page.</p>
      ) : (
        <ul aria-label="Library entries" tabIndex={0} onKeyDown={keyboard.onKeyDown}
          className={view === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-1.5"}>
          {lib.entries.map((entry, index) => {
            const id = entryId(entry);
            return (
              <EntryView key={id} entry={entry} view={view} selected={selected.has(id)} focused={keyboard.focus === index} readOnly={readOnly} renaming={renaming === id}
                onSelect={(additive) => { keyboard.setFocus(index); select(id, additive); }} onDropInto={(target) => dropInto(target)}
                onRename={(name) => { setRenaming(null); if (name) actions.renameEntry(entry, name); }} onStar={() => entry.type === "item" && !readOnly && actions.star(entry.item)} />
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-2">Arrows move, Space selects, Enter opens{readOnly ? "" : ", F2 renames, S stars, Delete removes, drag onto a folder or breadcrumb to move"}.</p>
      <Toast toast={lib.toast} onClose={() => lib.setToast(null)} onUndone={() => { lib.unhide([...ids, ...selected]); lib.router.refresh(); }} />
    </>
  );
}
