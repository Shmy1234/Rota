import { deepFreeze } from "./fields.js";

export function emptyModel() {
  return deepFreeze({
    shifts: {},
    assignments: [],
    availability: {},
    preferences: {},
    swaps: {},
    stamps: { availability: {}, preferences: {} },
  });
}

export function toState(model) {
  const { shifts, assignments, availability, preferences, swaps } = model;
  return { shifts, assignments, availability, preferences, swaps };
}

export function stampOf(entry) {
  return { hlc: entry.hlc, clientId: entry.clientId, clientSeq: entry.clientSeq };
}

export function withEntry(record, key, value) {
  return Object.freeze({ ...record, [key]: deepFreeze(structuredClone(value)) });
}

export function withoutEntry(record, key) {
  const { [key]: removed, ...rest } = record;
  return Object.freeze(rest);
}

export function withChanges(model, changes) {
  return Object.freeze({ ...model, ...changes });
}
