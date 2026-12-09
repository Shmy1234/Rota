import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const fixtureUrl = new URL("../fixtures/cafe-small.json", import.meta.url);

export const FIXTURE_PATH = fileURLToPath(fixtureUrl);
export const cafe = Object.freeze(JSON.parse(readFileSync(fixtureUrl, "utf8")));
export const MANAGER_ID = "m01";

export const WEEK_DATES = Object.freeze([
  "2030-01-07",
  "2030-01-08",
  "2030-01-09",
  "2030-01-10",
  "2030-01-11",
  "2030-01-12",
  "2030-01-13",
]);

export const TEMPLATES = Object.freeze([
  { key: "open", role: "opener", from: "06:00", to: "10:00", capacity: 1, undesirable: false },
  { key: "bar-am", role: "barista", from: "07:00", to: "13:00", capacity: 2, undesirable: false },
  { key: "bar-pm", role: "barista", from: "13:00", to: "19:00", capacity: 2, undesirable: false },
  { key: "cash-am", role: "cashier", from: "08:00", to: "14:00", capacity: 1, undesirable: false },
  { key: "cash-pm", role: "cashier", from: "14:00", to: "20:00", capacity: 1, undesirable: false },
  { key: "close", role: "barista", from: "19:00", to: "22:00", capacity: 1, undesirable: true },
]);

export function template(key) {
  return TEMPLATES.find((candidate) => candidate.key === key);
}

export function instant(date, time) {
  return `${date}T${time}:00Z`;
}

export function minuteInstant(epochMs) {
  return new Date(epochMs).toISOString().replace(/:\d\d\.\d{3}Z$/, ":00Z");
}

export function shiftOperation(date, shiftTemplate, shiftId = `${date}-${shiftTemplate.key}`) {
  return {
    type: "create_shift",
    payload: {
      shiftId,
      role: shiftTemplate.role,
      start: instant(date, shiftTemplate.from),
      end: instant(date, shiftTemplate.to),
      capacity: shiftTemplate.capacity,
      undesirable: shiftTemplate.undesirable,
    },
  };
}

export function weekShiftOperations(dates = WEEK_DATES) {
  return dates.flatMap((date) =>
    TEMPLATES.map((shiftTemplate) => shiftOperation(date, shiftTemplate)),
  );
}

export function engineOrg() {
  return {
    ...cafe.org,
    people: cafe.people.map((person) => ({
      id: person.id,
      name: person.name,
      kind: person.kind,
      roles: person.roles,
      maxWeeklyMinutes: person.maxWeeklyMinutes,
    })),
  };
}

export function staffIds() {
  return cafe.people.filter((person) => person.kind === "staff").map((person) => person.id);
}

export function credentials(personId) {
  const person = cafe.people.find((candidate) => candidate.id === personId);
  return { username: person.username, password: person.password };
}

export function fullDayWindows(date) {
  return [{ start: instant(date, "06:00"), end: instant(date, "22:00") }];
}
