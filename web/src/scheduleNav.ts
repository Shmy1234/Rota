import type { Shift } from "./types";

export type GridCoord = { day: number; index: number };

export function nextGridCoord(
  counts: readonly number[],
  current: GridCoord,
  key: string,
): GridCoord | undefined {
  const count = counts[current.day] ?? 0;
  if (key === "ArrowDown") {
    return current.index + 1 < count ? { day: current.day, index: current.index + 1 } : undefined;
  }
  if (key === "ArrowUp") {
    return current.index > 0 ? { day: current.day, index: current.index - 1 } : undefined;
  }
  if (key === "Home") {
    return count > 0 ? { day: current.day, index: 0 } : undefined;
  }
  if (key === "End") {
    return count > 0 ? { day: current.day, index: count - 1 } : undefined;
  }
  if (key === "ArrowRight") {
    for (let day = current.day + 1; day < counts.length; day += 1) {
      if (counts[day] > 0) return { day, index: Math.min(current.index, counts[day] - 1) };
    }
    return undefined;
  }
  if (key === "ArrowLeft") {
    for (let day = current.day - 1; day >= 0; day -= 1) {
      if (counts[day] > 0) return { day, index: Math.min(current.index, counts[day] - 1) };
    }
    return undefined;
  }
  return undefined;
}

export function matchesShiftFilter(
  shift: Shift,
  heldCount: number,
  roleFilter: string,
  onlyOpen: boolean,
): boolean {
  if (roleFilter !== "all" && shift.role !== roleFilter) return false;
  if (onlyOpen && (shift.cancelled || heldCount >= shift.capacity)) return false;
  return true;
}
