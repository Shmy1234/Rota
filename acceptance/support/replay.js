import assert from "node:assert/strict";
import { virtualClock } from "./devices.js";
import { engineOrg } from "./fixture.js";

const REPLAY_NOW_MS = Date.UTC(2030, 0, 1, 12, 0);

export async function replayInCausalOrder(sync, devices, originalLog, rng) {
  const clock = virtualClock({ nowMs: REPLAY_NOW_MS });
  const ledger = sync.createLedger({ org: engineOrg(), store: sync.memoryLedgerStore(), clock });
  const originalSeq = new Map(
    originalLog.map((entry) => [key(entry.clientId, entry.clientSeq), entry.seq]),
  );
  const cursors = new Map(devices.map((device) => [device, 0]));
  const progress = { cursors, delivered: new Set(), prefix: 0 };
  for (let ready = readyDevices(progress); ready.length > 0; ready = readyDevices(progress)) {
    const device = rng.pick(ready);
    const op = device.faults.sent[progress.cursors.get(device)];
    await ledger.submit(device.personId, device.clientId, [op]);
    progress.cursors.set(device, progress.cursors.get(device) + 1);
    markDelivered(progress, originalSeq.get(key(device.clientId, op.clientSeq)));
  }
  for (const [device, cursor] of progress.cursors) {
    assert.equal(cursor, device.faults.sent.length, `replay stalled for ${device.clientId}`);
  }
  return ledger;
}

function key(clientId, clientSeq) {
  return `${clientId}#${clientSeq}`;
}

function markDelivered(progress, seq) {
  if (seq === undefined) return;
  progress.delivered.add(seq);
  while (progress.delivered.has(progress.prefix + 1)) progress.prefix += 1;
}

function readyDevices(progress) {
  return [...progress.cursors]
    .filter(([device, cursor]) => cursor < device.faults.sent.length)
    .filter(([device, cursor]) => device.faults.sent[cursor].observedSeq <= progress.prefix)
    .map(([device]) => device);
}

export function registerProjection(state) {
  return {
    availability: withoutEmpty(state.availability),
    preferences: withoutEmpty(state.preferences),
  };
}

export function latestRegisterValues(log) {
  const availability = {};
  for (const entry of latestEntries(log, "set_availability", (p) => [p.personId, p.date])) {
    const { personId, date, windows } = entry.payload;
    availability[personId] = { ...availability[personId], [date]: windows };
  }
  const preferences = {};
  for (const entry of latestEntries(log, "set_preference", (p) => [p.personId, p.shiftId])) {
    const { personId, shiftId, preference } = entry.payload;
    if (preference !== "neutral") {
      preferences[personId] = { ...preferences[personId], [shiftId]: preference };
    }
  }
  return { availability, preferences };
}

function latestEntries(log, type, keyOf) {
  const latest = new Map();
  for (const entry of log.filter((candidate) => candidate.type === type)) {
    const register = JSON.stringify(keyOf(entry.payload));
    const current = latest.get(register);
    if (!current || compareTimestamps(entry, current) > 0) latest.set(register, entry);
  }
  return [...latest.values()];
}

function compareTimestamps(a, b) {
  if (a.hlc.wallMs !== b.hlc.wallMs) return a.hlc.wallMs - b.hlc.wallMs;
  if (a.hlc.counter !== b.hlc.counter) return a.hlc.counter - b.hlc.counter;
  if (a.clientId !== b.clientId) return a.clientId < b.clientId ? -1 : 1;
  return a.clientSeq - b.clientSeq;
}

function withoutEmpty(nested = {}) {
  return Object.fromEntries(
    Object.entries(nested).filter(([, inner]) => Object.keys(inner).length > 0),
  );
}
