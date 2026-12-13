"use client";

import { useState } from "react";
import type { LibraryItem } from "@/server/library/queries";
import { type Entry, entryId } from "./types";

type Options = {
  entries: Entry[]; view: "grid" | "list"; readOnly: boolean; selected: Set<string>; setSelected: (s: Set<string>) => void;
  select: (id: string, additive: boolean) => void; open: (entry: Entry) => void; rename: (id: string) => void; trash: () => void; star: (item: LibraryItem) => void;
};

const columns = () => (typeof window === "undefined" ? 3 : window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1);

export function useKeyboard({ entries, view, readOnly, selected, setSelected, select, open, rename, trash, star }: Options) {
  const [focus, setFocus] = useState(0);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = view === "grid" ? columns() : 1;
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: step, ArrowUp: -step };
    const entry = entries[focus];
    if (event.key in moves) setFocus((f) => Math.min(entries.length - 1, Math.max(0, f + moves[event.key])));
    else if (event.key === " " && entry) select(entryId(entry), true);
    else if (event.key === "Enter" && entry) open(entry);
    else if (event.key === "Escape") setSelected(new Set());
    else if ((event.ctrlKey || event.metaKey) && event.key === "a") setSelected(new Set(entries.map(entryId)));
    else if (readOnly) return;
    else if (event.key === "F2" && entry) rename(entryId(entry));
    else if (event.key === "Delete" && selected.size > 0) trash();
    else if (event.key.toLowerCase() === "s" && entry?.type === "item") star(entry.item);
    else return;
    event.preventDefault();
  };
  return { focus, setFocus, onKeyDown };
}
