import { applyExclusive, applyNonExclusive, emptyModel, parseOrganization } from "../src/index.js";

export const NOW_MS = Date.UTC(2030, 0, 1, 12, 0);

export function makeOrg(overrides = {}) {
  return parseOrganization({
    timezone: "UTC", minRestMinutes: 600, roles: ["barista", "cashier", "opener"],
    people: [
      { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
      { id: "p1", name: "Alex", kind: "staff", roles: ["barista", "opener"], maxWeeklyMinutes: 1200 },
      { id: "p2", name: "Bea", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
      { id: "p3", name: "Cal", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 400 },
    ],
    ...overrides,
  }, "org");
}

let counter = 0;
export function entry(actorId, type, payload) {
  counter += 1;
  return { actorId, clientId: `c-${actorId}`, clientSeq: counter, hlc: { wallMs: counter, counter: 0 }, type, payload };
}

export function shiftPayload(shiftId, start, end, extra = {}) {
  return { shiftId, role: "barista", start, end, capacity: 2, undesirable: false, ...extra };
}

export function modelWith(org, operations) {
  return operations.reduce((model, [actorId, type, payload]) => {
    const result = type.match(/^(create_shift|set_|propose_)/)
      ? applyNonExclusive(model, org, entry(actorId, type, payload))
      : applyExclusive(model, { org, nowMs: NOW_MS }, entry(actorId, type, payload));
    if (!result.ok) throw new Error(`setup step ${type} was rejected: ${result.reason}`);
    return result.model;
  }, emptyModel());
}

export function outcome(model, org, actorId, type, payload, nowMs = NOW_MS) {
  const result = applyExclusive(model, { org, nowMs }, entry(actorId, type, payload));
  return result.ok ? "ok" : result.reason;
}

export function after(model, org, actorId, type, payload) {
  const result = applyExclusive(model, { org, nowMs: NOW_MS }, entry(actorId, type, payload));
  if (!result.ok) throw new Error(`rejected: ${result.reason}`);
  return result.model;
}
