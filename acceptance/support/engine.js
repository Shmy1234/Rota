import { createDevice, virtualClock } from "./devices.js";
import { engineOrg, MANAGER_ID, shiftOperation, template } from "./fixture.js";
import { baseSeed, createRandom } from "./random.js";
import { runHistory } from "./simulation.js";

export const MINUTE_MS = 60_000;
export const START_MS = Date.UTC(2029, 11, 31, 8, 0);
export const CLOSE = shiftOperation("2030-01-07", template("close"));
export const CLOSE_ID = CLOSE.payload.shiftId;
const STEPS = 60;

export function loadSync() {
  return import("@rota/sync");
}

export function connectInMemory(sync) {
  return (world) => {
    const store = sync.memoryLedgerStore();
    const ledger = sync.createLedger({ org: engineOrg(), store, clock: virtualClock(world) });
    return { ledger, makeTransport: (personId) => sync.directTransport(ledger, personId) };
  };
}

export function engineHistory(sync, seed, exclusive = true) {
  const connect = connectInMemory(sync);
  return runHistory({ sync, seed, steps: STEPS, startMs: START_MS, exclusive, connect });
}

export async function engineWorld() {
  const sync = await loadSync();
  const world = { nowMs: START_MS };
  const { ledger, makeTransport } = connectInMemory(sync)(world);
  const device = (personId, options = {}) =>
    createDevice(sync, world, {
      personId,
      transport: makeTransport(personId),
      rng: createRandom(baseSeed()),
      ...options,
    });
  return { sync, world, ledger, device };
}

export async function withCloseShift(personIds) {
  const scene = await engineWorld();
  const manager = await scene.device(MANAGER_ID);
  await manager.submit(CLOSE);
  await manager.sync();
  const staff = [];
  for (const personId of personIds) staff.push(await scene.device(personId));
  for (const device of staff) await device.sync();
  return { ...scene, manager, staff };
}

export function claimOf(personId, shiftId = CLOSE_ID) {
  return { type: "claim_shift", payload: { shiftId, personId } };
}

export function availabilityOf(personId, date, windows) {
  return { type: "set_availability", payload: { personId, date, windows } };
}
