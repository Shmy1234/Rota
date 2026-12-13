import type { NavItem } from "./nav";

const paths: Record<NavItem["icon"], string> = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  library: "M4 5h6v14H4zM12 5h3v14h-3zM17.5 6l2.5-.6 3 13.6-2.6.6z",
  schedule: "M4 6h16v14H4zM4 10h16M9 4v4M15 4v4",
  shifts: "M4 7h10M4 12h16M4 17h7",
  availability: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2",
  sync: "M5 9a7 7 0 0 1 12-3l2 2M19 15a7 7 0 0 1-12 3l-2-2M19 4v4h-4M5 20v-4h4",
  ask: "M5 5h14v10H9l-4 4z",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
};

export function Icon({ name, className = "size-5" }: { name: NavItem["icon"]; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
