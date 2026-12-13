"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createFolder, moveEntries, rename, setStar, trashItems } from "@/server/library/actions";
import type { LibraryFolder, LibraryItem } from "@/server/library/queries";
import { type Entry, type Undo, entryId, splitIds } from "./types";

type Result = { ok: boolean; message?: string };

export function useLibrary(folders: LibraryFolder[], items: LibraryItem[], current: string | null) {
  const router = useRouter();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [patches, setPatches] = useState<Record<string, Partial<LibraryItem & LibraryFolder>>>({});
  const [toast, setToast] = useState<Undo | { message: string } | null>(null);
  const [, start] = useTransition();
  const entries = useMemo<Entry[]>(() => [
    ...folders.filter((f) => f.parentId === current).map((folder) => ({ type: "folder" as const, folder: { ...folder, ...patches[`f:${folder.id}`] } })),
    ...items.map((item) => ({ type: "item" as const, item: { ...item, ...patches[`i:${item.id}`] } })),
  ].filter((e) => !hidden.has(entryId(e))), [folders, items, current, patches, hidden]);

  const run = (optimistic: () => void, revert: () => void, action: () => Promise<Result>, undo?: Undo) => {
    optimistic();
    start(async () => {
      const result = await action();
      if (!result.ok) { revert(); setToast({ message: result.message ?? "That did not save." }); return; }
      setToast(undo ?? null);
      router.refresh();
    });
  };
  const hide = (ids: string[]) => setHidden((h) => new Set([...h, ...ids]));
  const unhide = (ids: string[]) => setHidden((h) => new Set([...h].filter((id) => !ids.includes(id))));
  const clearHidden = () => setHidden(new Set());
  const patch = (id: string, value: Partial<LibraryItem & LibraryFolder>) => setPatches((p) => ({ ...p, [id]: { ...p[id], ...value } }));
  return { entries, toast, setToast, run, hide, unhide, clearHidden, patch, router };
}

export function useLibraryActions(lib: ReturnType<typeof useLibrary>, current: string | null) {
  const move = (ids: string[], target: string | null) => {
    const { items, folders } = splitIds(ids);
    lib.run(() => lib.hide(ids), () => lib.unhide(ids), () => moveEntries(items, folders, target),
      { message: `Moved ${ids.length} ${ids.length === 1 ? "entry" : "entries"}.`, undo: () => moveEntries(items, folders, current) });
  };
  const trash = (ids: string[]) => {
    const { items } = splitIds(ids);
    if (items.length === 0) return lib.setToast({ message: "Folders are kept. Move their runs out to tidy up." });
    const itemIds = items.map((id) => `i:${id}`);
    lib.run(() => lib.hide(itemIds), () => lib.unhide(itemIds), () => trashItems(items, true),
      { message: `Deleted ${items.length} ${items.length === 1 ? "run" : "runs"}.`, undo: () => trashItems(items, false) });
  };
  const renameEntry = (entry: Entry, name: string) => {
    const id = entryId(entry);
    const before = entry.type === "folder" ? entry.folder.name : entry.item.name;
    lib.run(() => lib.patch(id, { name }), () => lib.patch(id, { name: before }), () => rename(entry.type, id.slice(2), name));
  };
  const star = (item: LibraryItem) => {
    lib.run(() => lib.patch(`i:${item.id}`, { starred: !item.starred }), () => lib.patch(`i:${item.id}`, { starred: item.starred }), () => setStar(item.id, !item.starred));
  };
  const newFolder = (name: string) => lib.run(() => undefined, () => undefined, () => createFolder(name, current));
  return { move, trash, renameEntry, star, newFolder };
}
