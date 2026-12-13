import Link from "next/link";
import type { LibraryItem } from "@/server/library/queries";
import { itemHref } from "./types";

export function RecentStrip({ items, title = "Recent" }: { items: LibraryItem[]; title?: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="recent" className="mb-8">
      <h2 id="recent" className="mb-3 text-lg font-semibold">{title}</h2>
      <ul className="flex gap-3 overflow-x-auto pb-2">
        {items.map((item) => (
          <li key={item.id} className="w-60 shrink-0">
            <Link href={itemHref(item)} className="block rounded-lg border border-line bg-surface p-3 transition hover:-translate-y-px hover:border-line-strong motion-reduce:transform-none">
              <p className="truncate font-medium">{item.starred ? "★ " : ""}{item.name}</p>
              <p className="truncate text-xs text-ink-2">{item.kind === "sync" ? "Sync scene" : "Schedule"}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
