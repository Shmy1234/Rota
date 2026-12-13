"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { RunSummary } from "@/server/runs/types";
import { AskChat } from "../ai/AskChat";
import { ThemeToggle } from "../ui/ThemeToggle";
import { CommandPalette } from "./CommandPalette";
import { MobileNav, Sidebar } from "./Sidebar";

type Props = { children: React.ReactNode; runs: RunSummary[]; usage: { used: number; limit: number }; name: string; isGuest: boolean };

function runFromPath(pathname: string) {
  const match = pathname.match(/^\/app\/(?:schedule|shifts|availability|sync)\/([^/]+)/);
  return match?.[1];
}

export function ShellFrame({ children, runs, usage, name, isGuest }: Props) {
  const pathname = usePathname();
  const [palette, setPalette] = useState(false);
  const [panel, setPanel] = useState(false);
  const [used, setUsed] = useState(usage.used);
  const openAsk = useCallback(() => setPanel(true), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "k") setPalette((v) => !v);
      else if (key === "j") setPanel((v) => !v);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex min-h-svh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar usage={{ used, limit: usage.limit }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/95 px-4">
          <button type="button" onClick={() => setPalette(true)} className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border border-line px-3 text-left text-sm text-ink-2 hover:bg-surface-2 sm:max-w-sm">
            Search pages and runs<kbd className="ml-auto hidden font-mono text-xs sm:inline">Ctrl K</kbd>
          </button>
          <div className="flex items-center gap-2 text-sm">
            {isGuest ? <span className="hidden rounded-full bg-wait-soft px-2.5 py-1 text-xs sm:inline">Demo, read-only</span> : null}
            <span className="hidden max-w-40 truncate text-ink-2 sm:inline">{name}</span>
            <button type="button" onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-controls="ask-panel" className="min-h-10 rounded-lg px-3 font-medium hover:bg-surface-2">Copilot</button>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 md:px-8 md:pb-10">{children}</main>
      </div>
      {panel ? (
        <aside id="ask-panel" aria-label="Copilot" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-line bg-surface p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Copilot</h2>
            <button type="button" onClick={() => setPanel(false)} className="min-h-10 rounded-lg px-3 text-sm hover:bg-surface-2">Close</button>
          </div>
          <AskChat runs={runs} initialRunId={runFromPath(pathname)} compact onUsage={setUsed} />
        </aside>
      ) : null}
      <CommandPalette open={palette} onClose={() => setPalette(false)} runs={runs} openAsk={openAsk} />
      <MobileNav />
    </div>
  );
}
