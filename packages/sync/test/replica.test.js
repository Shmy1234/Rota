import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createLedger, createReplica, directTransport, httpTransport, memoryLedgerStore, memoryReplicaStore,
} from "../src/index.js";

const NOW = Date.UTC(2030, 0, 1, 12, 0);
const ORG = {
  timezone: "UTC", minRestMinutes: 600, roles: ["barista"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p1", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
  ],
};
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-08T07:00:00Z",
  end: "2030-01-08T13:00:00Z", capacity: 1, undesirable: false };
const clock = { now: () => NOW };

function replicaFor(actorId, org) {
  return createReplica({ clientId: `d-${actorId}`, actorId, store: memoryReplicaStore(), clock, org });
}

test("an offline edit shows in the local state at once and an exclusive one only as pending", async () => {
  const manager = await replicaFor("m1", ORG);
  await manager.submit({ type: "create_shift", payload: SHIFT });
  await manager.submit({ type: "assign", payload: { shiftId: "s1", personId: "p1" } });
  const view = manager.view();
  assert.deepEqual(Object.keys(view.local.shifts), ["s1"]);
  assert.deepEqual(view.confirmed.shifts, {});
  assert.deepEqual(view.local.assignments, []);
  assert.deepEqual(view.pending.map((item) => item.type), ["assign"]);
});

test("a known organization keeps a forbidden edit out of the local state", async () => {
  const staff = await replicaFor("p1", ORG);
  await staff.submit({ type: "create_shift", payload: SHIFT });
  assert.deepEqual(staff.view().local.shifts, {});
  assert.equal(staff.status(1).status, "pending");
});

test("sync records outcomes and folds the pulled log into the confirmed state", async () => {
  const ledger = createLedger({ org: ORG, store: memoryLedgerStore(), clock });
  const manager = await replicaFor("m1", ORG);
  await manager.submit({ type: "create_shift", payload: SHIFT });
  await manager.submit({ type: "assign", payload: { shiftId: "s1", personId: "p1" } });
  assert.deepEqual(await manager.sync(directTransport(ledger, "m1")), { pushed: 2, pulled: 2 });
  assert.deepEqual([manager.status(1).status, manager.status(2).status], ["accepted", "confirmed"]);
  assert.deepEqual(manager.view().confirmed, await ledger.state());
  assert.equal(manager.cursor(), 2);
});

test("the HTTP transport posts batches and reports refusals with their code", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push([url, init?.method ?? "GET"]);
    const refused = init?.method === "POST";
    const body = refused ? { error: "device_bound" } : { entries: [], head: 0 };
    return { ok: !refused, status: refused ? 403 : 200, text: async () => JSON.stringify(body) };
  };
  const transport = httpTransport({ baseUrl: "http://rota.test", token: "t", fetch });
  assert.deepEqual(await transport.pull(0, 500), { entries: [], head: 0 });
  await assert.rejects(transport.push("d1", []), { name: "HttpError", status: 403, code: "device_bound" });
  assert.deepEqual(calls, [
    ["http://rota.test/v1/ops?after=0&limit=500", "GET"],
    ["http://rota.test/v1/ops", "POST"],
  ]);
});
