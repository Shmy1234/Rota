export type NavItem = { href: string; label: string; icon: "home" | "library" | "schedule" | "shifts" | "availability" | "sync" | "ask" | "settings" };

export const NAV: NavItem[] = [
  { href: "/app", label: "Dashboard", icon: "home" },
  { href: "/app/library", label: "Library", icon: "library" },
  { href: "/app/schedule", label: "Schedule", icon: "schedule" },
  { href: "/app/shifts", label: "Shifts", icon: "shifts" },
  { href: "/app/availability", label: "Availability", icon: "availability" },
  { href: "/app/sync", label: "Offline sync demo", icon: "sync" },
  { href: "/app/ask", label: "Ask AI", icon: "ask" },
];

export const FEATURE_OF = { schedule: "/app/schedule", sync: "/app/sync" } as const;
