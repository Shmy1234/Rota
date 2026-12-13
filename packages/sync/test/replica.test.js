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

test("offline claim race and swap race resolve cleanly and converge across replicas", async () => {
  const twoStaff = {
    ...ORG,
    people: [
      ...ORG.people,
      { id: "p2", name: "Bea", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    ],
  };
  const ledger = createLedger({ org: twoStaff, store: memoryLedgerStore(), clock });
  const manager = await replicaFor("m1", twoStaff);
  const p1 = await replicaFor("p1", twoStaff);
  const p2 = await replicaFor("p2", twoStaff);
  await manager.submit({ type: "create_shift", payload: SHIFT });
  await manager.sync(directTransport(ledger, "m1"));
  await p1.sync(directTransport(ledger, "p1"));
  await p2.sync(directTransport(ledger, "p2"));

  await p1.submit({ type: "claim_shift", payload: { shiftId: "s1", personId: "p1" } });
  await p2.submit({ type: "claim_shift", payload: { shiftId: "s1", personId: "p2" } });
  await p1.sync(directTransport(ledger, "p1"));
  await p2.sync(directTransport(ledger, "p2"));
  await p1.sync(directTransport(ledger, "p1"));

  assert.equal(p1.status(1).status, "confirmed");
  assert.equal(p2.status(1).status, "rejected");
  assert.equal(p2.view().rejected[0].reason, "capacity_full");
  assert.deepEqual(p1.view().confirmed, p2.view().confirmed);

  await p1.submit({ type: "propose_swap", payload: { swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: null } });
  await p1.sync(directTransport(ledger, "p1"));
  await p2.sync(directTransport(ledger, "p2"));

  await p1.submit({ type: "withdraw_swap", payload: { swapId: "w1" } });
  await p2.submit({ type: "accept_swap", payload: { swapId: "w1" } });
  await p1.sync(directTransport(ledger, "p1"));
  await p2.sync(directTransport(ledger, "p2"));
  await p1.sync(directTransport(ledger, "p1"));

  assert.equal(p1.status(3).status, "confirmed");
  assert.equal(p2.status(2).status, "rejected");
  assert.equal(p2.status(2).reason, "swap_closed");
  assert.deepEqual(p1.view().confirmed, p2.view().confirmed);
});

test("replica survives restart and recovers from a dropped push response", async () => {
  const ledger = createLedger({ org: ORG, store: memoryLedgerStore(), clock });
  const store = memoryReplicaStore();
  const first = await createReplica({ clientId: "d-m1", actorId: "m1", store, clock, org: ORG });
  await first.submit({ type: "create_shift", payload: SHIFT });
  const inner = directTransport(ledger, "m1");
  let dropOnce = true;
  const flaky = {
    push: async (clientId, ops) => {
      const results = await inner.push(clientId, ops);
      if (dropOnce) {
        dropOnce = false;
        throw new Error("connection lost after server commit");
      }
      return results;
    },
    pull: (after, limit) => inner.pull(after, limit),
  };
  await assert.rejects(first.sync(flaky), /connection lost/);
  assert.equal(first.status(1).status, "pending");

  const restarted = await createReplica({ clientId: "d-m1", actorId: "m1", store, clock, org: ORG });
  assert.equal(restarted.status(1).status, "pending");
  await restarted.sync(flaky);
  assert.equal(restarted.status(1).status, "accepted");
  assert.equal(restarted.cursor(), 1);
  assert.deepEqual(restarted.view().confirmed, await ledger.state());
});

test("httpTransport normalizes trailing slash and handles non-JSON error responses", async () => {
  const urls = [];
  const fetch = async (url) => {
    urls.push(url);
    return { ok: false, status: 502, text: async () => "Bad Gateway" };
  };
  const base = ["http:", "", "rota.test", ""].join("/");
  const transport = httpTransport({ baseUrl: base, token: "t", fetch });
  await assert.rejects(transport.pull(5, 100), { name: "HttpError", status: 502, code: undefined });
  assert.deepEqual(urls, [[["http:", "", "rota.test"].join("/"), "v1", "ops?after=5&limit=100"].join("/")]);
});

test("sync pushes in 500-operation batches and pulls in 500-entry pages", async () => {
  const ledger = createLedger({ org: ORG, store: memoryLedgerStore(), clock });
  const manager = await replicaFor("m1", ORG);
  for (let i = 1; i <= 505; i += 1) {
    await manager.submit({ type: "create_shift", payload: { ...SHIFT, shiftId: `s${i}` } });
  }
  const inner = directTransport(ledger, "m1");
  const pushSizes = [];
  const pullPages = [];
  const spy = {
    push: (clientId, ops) => {
      pushSizes.push(ops.length);
      return inner.push(clientId, ops);
    },
    pull: async (afterSeq, limit) => {
      const page = await inner.pull(afterSeq, limit);
      pullPages.push({ afterSeq, limit, count: page.entries.length });
      return page;
    },
  };
  assert.deepEqual(await manager.sync(spy), { pushed: 505, pulled: 505 });
  assert.deepEqual(pushSizes, [500, 5]);
  assert.deepEqual(pullPages, [
    { afterSeq: 0, limit: 500, count: 500 },
    { afterSeq: 500, limit: 500, count: 5 },
  ]);
  assert.equal(manager.cursor(), 505);

  const staff = await replicaFor("p1", ORG);
  const staffPages = [];
  const staffInner = directTransport(ledger, "p1");
  const staffSpy = {
    push: (clientId, ops) => staffInner.push(clientId, ops),
    pull: async (afterSeq, limit) => {
      const page = await staffInner.pull(afterSeq, limit);
      staffPages.push(page.entries.length);
      return page;
    },
  };
  assert.deepEqual(await staff.sync(staffSpy), { pushed: 0, pulled: 505 });
  assert.deepEqual(staffPages, [500, 5]);
  assert.equal(Object.keys(staff.view().confirmed.shifts).length, 505);
});

test("an optimistic non-exclusive edit disappears from local state after the server rejects it", async () => {
  const ledger = createLedger({ org: ORG, store: memoryLedgerStore(), clock });
  const first = await createReplica({ clientId: "d-m1-a", actorId: "m1", store: memoryReplicaStore(), clock, org: ORG });
  await first.submit({ type: "create_shift", payload: SHIFT });
  await first.sync(directTransport(ledger, "m1"));

  const futureClock = { now: () => NOW + 25 * 60 * 60 * 1000 };
  const second = await createReplica({
    clientId: "d-m1-b", actorId: "m1", store: memoryReplicaStore(), clock: futureClock, org: ORG,
  });
  await second.submit({ type: "create_shift", payload: { ...SHIFT, shiftId: "s-future" } });
  assert.ok(second.view().local.shifts["s-future"]);
  assert.equal(second.view().confirmed.shifts["s-future"], undefined);

  await second.sync(directTransport(ledger, "m1"));
  const view = second.view();
  assert.equal(view.local.shifts["s-future"], undefined);
  assert.equal(view.confirmed.shifts["s-future"], undefined);
  assert.equal(second.status(1).status, "rejected");
  assert.equal(second.status(1).reason, "invalid");
  assert.deepEqual(view.rejected.map((item) => [item.clientSeq, item.reason]), [[1, "invalid"]]);
  assert.deepEqual(view.local, view.confirmed);
});
