"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RunSummary } from "@/server/runs/types";
import { setTheme } from "../ui/ThemeToggle";
import { NAV } from "./nav";

type Command = { id: string; label: string; group: string; run: () => void };

function useCommands(runs: RunSummary[], openAsk: () => void): Command[] {
  const router = useRouter();
  return useMemo(() => [
    ...NAV.map((n) => ({ id: n.href, label: n.label, group: "Go to", run: () => router.push(n.href) })),
    { id: "settings", label: "Settings", group: "Go to", run: () => router.push("/app/settings") },
    { id: "ask-panel", label: "Open copilot panel", group: "Actions", run: openAsk },
    { id: "light", label: "Use light theme", group: "Actions", run: () => setTheme("light") },
    { id: "dark", label: "Use dark theme", group: "Actions", run: () => setTheme("dark") },
    ...runs.map((r) => ({ id: r.id, label: r.title, group: "Runs", run: () => router.push(`/app/${r.kind}/${r.id}`) })),
  ], [router, runs, openAsk]);
}

export function CommandPalette({ open, onClose, runs, openAsk }: { open: boolean; onClose: () => void; runs: RunSummary[]; openAsk: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const commands = useCommands(runs, openAsk);
  const shown = commands.filter((c) => c.label.toLowerCase().includes(query.toLowerCase())).slice(0, 12);
  useEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) node.showModal();
    if (!open && node?.open) node.close();
  }, [open]);
  const choose = (command?: Command) => {
    if (!command) return;
    onClose();
    setQuery("");
    command.run();
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") setIndex((i) => Math.min(i + 1, shown.length - 1));
    else if (event.key === "ArrowUp") setIndex((i) => Math.max(i - 1, 0));
    else if (event.key === "Enter") choose(shown[index]);
    else return;
    event.preventDefault();
  };
  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Command palette" onClick={(e) => e.target === dialog.current && onClose()}
      className="m-auto mt-[12vh] w-[min(92vw,34rem)] rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40">
      <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} onKeyDown={onKey}
        placeholder="Type a page, run or action" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="palette-list"
        aria-activedescendant={shown[index] ? `cmd-${index}` : undefined} className="min-h-12 w-full border-b border-line bg-transparent px-4 outline-none" />
      <ul id="palette-list" role="listbox" className="max-h-80 overflow-y-auto p-2">
        {shown.length === 0 ? <li className="px-3 py-2 text-sm text-ink-2">Nothing matches.</li> : shown.map((c, i) => (
          <li key={c.id} id={`cmd-${i}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onClick={() => choose(c)}
            className={`flex cursor-pointer justify-between rounded-lg px-3 py-2 text-sm ${i === index ? "bg-accent-soft text-accent" : ""}`}>
            <span>{c.label}</span><span className="text-xs text-ink-2">{c.group}</span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
