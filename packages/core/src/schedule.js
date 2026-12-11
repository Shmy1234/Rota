import { localDateOf } from "./calendar.js";
import { findPerson } from "./people.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function heldShifts(model, personId) {
  return model.assignments
    .filter((assignment) => assignment.personId === personId)
    .map((assignment) => model.shifts[assignment.shiftId])
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

function gapsBetween(shifts) {
  const gaps = [];
  let latestEnd = -Infinity;
  for (const shift of shifts) {
    gaps.push(Date.parse(shift.start) - latestEnd);
    latestEnd = Math.max(latestEnd, Date.parse(shift.end));
  }
  return gaps.slice(1);
}

export function mondayOf(org, instant) {
  const date = localDateOf(org, instant);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const monday = new Date(Date.parse(`${date}T00:00:00Z`) - ((weekday + 6) % 7) * DAY_MS);
  return monday.toISOString().slice(0, 10);
}

function minutesByWeek(org, shifts) {
  const totals = new Map();
  for (const shift of shifts) {
    const week = mondayOf(org, shift.start);
    const minutes = (Date.parse(shift.end) - Date.parse(shift.start)) / MINUTE_MS;
    totals.set(week, (totals.get(week) ?? 0) + minutes);
  }
  return [...totals.values()];
}

export function scheduleReason(model, org, personId) {
  const shifts = heldShifts(model, personId);
  const gaps = gapsBetween(shifts);
  if (gaps.some((gap) => gap < 0)) return "overlap";
  if (gaps.some((gap) => gap < org.minRestMinutes * MINUTE_MS)) return "min_rest";
  const limit = findPerson(org, personId).maxWeeklyMinutes;
  if (minutesByWeek(org, shifts).some((minutes) => minutes > limit)) return "max_hours";
  return null;
}

export function isQualified(org, personId, shift) {
  return findPerson(org, personId).roles.includes(shift.role);
}

