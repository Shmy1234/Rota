import { useEffect, useRef } from "react";

export const ROUTES = [
  { id: "schedule", label: "Schedule", staffOnly: false },
  { id: "available", label: "Available shifts", staffOnly: true },
  { id: "mine", label: "My shifts", staffOnly: true },
  { id: "pending", label: "Pending", staffOnly: false },
  { id: "swaps", label: "Swaps", staffOnly: false },
  { id: "availability", label: "Availability", staffOnly: false },
] as const;

export function WorkspaceNav({ current, staff }: { current: string; staff: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [current]);

  const shiftsActive = ["schedule", "mine", "available"].includes(current);
  return (
    <nav className="tabs workspace-tabs" aria-label="Sections">
      {ROUTES.filter((route) => !route.staffOnly || staff).map(({ id, label }) => (
        <a key={id} className={id === "pending" ? "pending-tab" : "desktop-tab"}
          href={`#/${id}`} aria-current={current === id ? "page" : undefined}>{label}</a>
      ))}
      <a className="desktop-tab" href="#/demo">Two-phone demo</a>
      <a className="desktop-tab" href="#/results">Results</a>
      <a className="mobile-shifts-tab" href={staff ? "#/mine" : "#/schedule"}
        aria-current={shiftsActive ? "location" : undefined}>Shifts</a>
      <details className="mobile-more" ref={menu}
        onKeyDown={(event) => {
          if (event.key === "Escape" && menu.current?.open) {
            menu.current.open = false;
            menu.current.querySelector("summary")?.focus();
          }
        }}>
        <summary>More</summary>
        <div className="more-links">
          {staff && <a href="#/available" aria-current={current === "available" ? "page" : undefined}>Available shifts</a>}
          {staff && <a href="#/schedule" aria-current={current === "schedule" ? "page" : undefined}>Schedule</a>}
          <a href="#/swaps" aria-current={current === "swaps" ? "page" : undefined}>Swaps</a>
          <a href="#/availability" aria-current={current === "availability" ? "page" : undefined}>Availability</a>
          <a href="#/demo">Two-phone demo</a>
          <a href="#/results">Results</a>
        </div>
      </details>
    </nav>
  );
}
