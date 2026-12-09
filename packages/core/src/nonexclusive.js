import { lastMinuteDateOf, localDateOf } from "./calendar.js";
import { compareStamps } from "./stamps.js";
import { findPerson, isManager, mayActFor } from "./people.js";
import { stampOf, withChanges, withEntry, withoutEntry } from "./model.js";

const accepted = (model) => ({ ok: true, model });
const rejected = (reason) => ({ ok: false, reason });
const firstReason = (checks) => checks.map((check) => check()).find((reason) => reason) ?? null;

function windowsInsideDate(org, payload) {
  return payload.windows.every(
    (window) =>
      localDateOf(org, window.start) === payload.date &&
      lastMinuteDateOf(org, window.end) === payload.date,
  );
}

function checkCreateShift(model, org, entry) {
  const { payload } = entry;
  return firstReason([
    () => (isManager(org, entry.actorId) ? null : "forbidden"),
    () => (org.roles.includes(payload.role) ? null : "invalid"),
    () => (localDateOf(org, payload.start) === localDateOf(org, payload.end) ? null : "invalid"),
    () => (Object.hasOwn(model.shifts, payload.shiftId) ? "duplicate" : null),
  ]);
}

function applyCreateShift(model, org, entry) {
  const { shiftId, ...shift } = entry.payload;
  return withChanges(model, { shifts: withEntry(model.shifts, shiftId, { ...shift, cancelled: false }) });
}

function checkSetAvailability(model, org, entry) {
  const { payload } = entry;
  return firstReason([
    () => (mayActFor(org, entry.actorId, payload.personId) ? null : "forbidden"),
    () => (findPerson(org, payload.personId) ? null : "not_found"),
    () => (windowsInsideDate(org, payload) ? null : "invalid"),
  ]);
}

function registerWrite(stamps, key, entry) {
  const current = stamps[key];
  return current === undefined || compareStamps(stampOf(entry), current) > 0;
}

function applyAvailability(model, org, entry) {
  const { personId, date, windows } = entry.payload;
  const key = `${personId}/${date}`;
  if (!registerWrite(model.stamps.availability, key, entry)) return model;
  const days = withEntry(model.availability[personId] ?? {}, date, windows);
  return withChanges(model, {
    availability: withEntry(model.availability, personId, days),
    stamps: { ...model.stamps, availability: withEntry(model.stamps.availability, key, stampOf(entry)) },
  });
}

function checkSetPreference(model, org, entry) {
  const { payload } = entry;
  return firstReason([
    () => (mayActFor(org, entry.actorId, payload.personId) ? null : "forbidden"),
    () => (findPerson(org, payload.personId) ? null : "not_found"),
    () => (Object.hasOwn(model.shifts, payload.shiftId) ? null : "not_found"),
  ]);
}

function preferencesAfter(preferences, payload) {
  const marks = { ...(preferences[payload.personId] ?? {}) };
  if (payload.preference === "neutral") delete marks[payload.shiftId];
  else marks[payload.shiftId] = payload.preference;
  if (Object.keys(marks).length === 0) return withoutEntry(preferences, payload.personId);
  return withEntry(preferences, payload.personId, marks);
}

function applyPreference(model, org, entry) {
  const { personId, shiftId } = entry.payload;
  const key = `${personId}/${shiftId}`;
  if (!registerWrite(model.stamps.preferences, key, entry)) return model;
  return withChanges(model, {
    preferences: preferencesAfter(model.preferences, entry.payload),
    stamps: { ...model.stamps, preferences: withEntry(model.stamps.preferences, key, stampOf(entry)) },
  });
}

function checkProposeSwap(model, org, entry) {
  const { payload } = entry;
  const known = (shiftId) => Object.hasOwn(model.shifts, shiftId);
  return firstReason([
    () => (findPerson(org, entry.actorId) ? null : "forbidden"),
    () => (payload.toPersonId === entry.actorId ? "invalid" : null),
    () => (known(payload.shiftId) && findPerson(org, payload.toPersonId) ? null : "not_found"),
    () => (payload.counterShiftId === null || known(payload.counterShiftId) ? null : "not_found"),
    () => (Object.hasOwn(model.swaps, payload.swapId) ? "duplicate" : null),
  ]);
}

function applyProposeSwap(model, org, entry) {
  const { swapId, shiftId, toPersonId, counterShiftId } = entry.payload;
  const swap = { fromPersonId: entry.actorId, shiftId, toPersonId, counterShiftId, status: "open" };
  return withChanges(model, { swaps: withEntry(model.swaps, swapId, swap) });
}

const HANDLERS = {
  create_shift: { check: checkCreateShift, apply: applyCreateShift },
  set_availability: { check: checkSetAvailability, apply: applyAvailability },
  set_preference: { check: checkSetPreference, apply: applyPreference },
  propose_swap: { check: checkProposeSwap, apply: applyProposeSwap },
};

export function applyNonExclusive(model, org, entry) {
  const handler = HANDLERS[entry.type];
  if (!handler) throw new TypeError(`not a non-exclusive operation: ${entry.type}`);
  const reason = handler.check(model, org, entry);
  return reason ? rejected(reason) : accepted(handler.apply(model, org, entry));
}
