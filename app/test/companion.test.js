import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createLedger, createReplica, directTransport, memoryLedgerStore, memoryReplicaStore } from "@rota/sync";
import { openCompanion } from "../src/companion.js";
import { replicaStore } from "../src/replicaStore.js";

const now = Date.UTC(2030, 0, 1, 12);
const clock = { now: () => now };
const org = {
  timezone: "UTC", minRestMinutes: 600, roles: ["barista"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p1", name: "Cal", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p2", name: "Dee", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
  ],
};
const shift = { shiftId: "last", role: "barista", start: "2030-01-08T19:00:00Z",
  end: "2030-01-08T22:00:00Z", capacity: 1, undesirable: true };

function database(native) {
  return {
    execAsync: async (sql) => native.exec(sql),
    getFirstAsync: async (sql, ...args) => native.prepare(sql).get(...args),
    runAsync: async (sql, ...args) => native.prepare(sql).run(...args),
  };
}

test("mobile claims survive reopening the SQLite replica and show separate server outcomes", async () => {
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock });
  const manager = await createReplica({ clientId: "m1-phone", actorId: "m1", store: memoryReplicaStore(), clock, org });
  await manager.submit({ type: "create_shift", payload: shift });
  await manager.sync(directTransport(ledger, "m1"));

  const sqlite = new DatabaseSync(":memory:");
  try {
    const store = (personId) => replicaStore(database(sqlite), "https://rota.test", personId);
    const open = async (personId, cachedOrg) => openCompanion({
      personId, org: cachedOrg, store: await store(personId), clock, newClientId: () => personId + "-phone",
    });
    const cal = await open("p1", org);
    const dee = await open("p2", org);
    await cal.sync(directTransport(ledger, "p1"));
    await dee.sync(directTransport(ledger, "p2"));
    assert.deepEqual(cal.read().open.map(({ id }) => id), ["last"]);

    await Promise.all([cal.claim("last"), cal.claim("last"), dee.claim("last")]);
    const reopened = await open("p1");
    assert.equal(reopened.read().pending.length, 1);
    assert.equal(reopened.read().confirmed.length, 0);
    assert.equal(reopened.read().open.length, 0);

    assert.deepEqual((await dee.sync(directTransport(ledger, "p2"))).confirmed, ["last"]);
    assert.deepEqual((await reopened.sync(directTransport(ledger, "p1"))).confirmed, []);
    assert.deepEqual(dee.read().confirmed.map(({ id }) => id), ["last"]);
    assert.equal(dee.read().pending.length, 0);
    assert.equal(reopened.read().confirmed.length, 0);
    assert.equal(reopened.read().pending.length, 0);
    assert.equal(reopened.read().rejected[0].reason, "capacity_full");
    assert.equal((await open("p1")).read().rejected[0].reason, "capacity_full");
  } finally {
    sqlite.close();
  }
});
