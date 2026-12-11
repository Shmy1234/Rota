import type { Org, Person, Window } from "./types";

export const MAX_AVAILABILITY_WINDOWS = 4;

export type TimeSpan = { from: string; to: string };

export function defaultAvailabilityPerson(org: Org, me: Person): string {
  if (me.kind !== "manager") return me.id;
  return org.people.find((person) => person.kind === "staff")?.id ?? me.id;
}

export function spansFromWindows(windows: readonly Window[] | undefined): TimeSpan[] {
  if (!windows || windows.length === 0) return [];
  return windows.map((window) => ({
    from: window.start.slice(11, 16),
    to: window.end.slice(11, 16),
  }));
}

export function validateSpans(spans: readonly TimeSpan[]): string | undefined {
  if (spans.length > MAX_AVAILABILITY_WINDOWS) {
    return `At most ${MAX_AVAILABILITY_WINDOWS} windows per day.`;
  }
  for (let index = 0; index < spans.length; index += 1) {
    const current = spans[index];
    if (!current.from || !current.to || current.to <= current.from) {
      return "Each window must end after it starts.";
    }
    if (index > 0 && current.from < spans[index - 1].to) {
      return "Windows must be in chronological order without overlapping.";
    }
  }
  return undefined;
}

export function toPayloadWindows(date: string, spans: readonly TimeSpan[]): Window[] {
  return spans.map((span) => ({
    start: `${date}T${span.from}:00Z`,
    end: `${date}T${span.to}:00Z`,
  }));
}

export function spansEqual(a: readonly TimeSpan[], b: readonly TimeSpan[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, index) => item.from === b[index].from && item.to === b[index].to);
}
