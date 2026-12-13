"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Mark } from "../brand/Mark";
import { Icon } from "./Icon";
import { NAV } from "./nav";

const KEY = "rota-sidebar";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));
const read = () => localStorage.getItem(KEY) === "collapsed";

function toggle() {
  localStorage.setItem(KEY, read() ? "open" : "collapsed");
  listeners.forEach((fn) => fn());
}

export const isActive = (pathname: string, href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

export function Sidebar({ usage }: { usage: { used: number; limit: number } }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const items = [...NAV, { href: "/app/settings", label: "Settings", icon: "settings" as const }];
  return (
    <aside className={`sticky top-0 hidden h-svh shrink-0 flex-col border-r border-line bg-surface md:flex ${collapsed ? "w-16" : "w-60"}`}>
      <div className="flex h-14 items-center justify-between px-3">
        <Link href="/app" aria-label="Rota dashboard" className="flex items-center gap-2 rounded-md font-display text-lg">
          <Mark size={26} />{collapsed ? null : "Rota"}
        </Link>
        <button type="button" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
          className="grid size-9 place-items-center rounded-md text-ink-2 hover:bg-surface-2">
          <svg viewBox="0 0 24 24" className={`size-4 ${collapsed ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
      </div>
      <nav aria-label="App" className="flex flex-1 flex-col gap-0.5 px-2">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors ${active ? "bg-accent-soft font-semibold text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
              <Icon name={item.icon} />{collapsed ? <span className="sr-only">{item.label}</span> : item.label}
            </Link>
          );
        })}
      </nav>
      {collapsed ? null : (
        <div className="m-3 rounded-lg border border-line p-3 text-xs text-ink-2">
          <p><span className="font-semibold text-ink">{Math.max(usage.limit - usage.used, 0)}</span> of {usage.limit} questions left today</p>
          <div className="mt-2 h-1.5 rounded-full bg-surface-2" role="presentation">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (usage.used / usage.limit) * 100)}%` }} />
          </div>
          <p className="mt-2"><kbd className="font-mono">Ctrl K</kbd> commands, <kbd className="font-mono">Ctrl J</kbd> copilot</p>
        </div>
      )}
    </aside>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="App" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {NAV.filter((n) => n.icon !== "home").map((item) => (
        <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive(pathname, item.href) ? "text-accent" : "text-ink-2"}`}>
          <Icon name={item.icon} className="size-5" /><span className="max-w-full truncate px-0.5">{item.label.replace("Offline sync demo", "Sync")}</span>
        </Link>
      ))}
    </nav>
  );
}
