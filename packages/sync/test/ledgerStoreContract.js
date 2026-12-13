import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createLedger, DeviceBoundError, IdempotencyMismatchError, SequenceGapError,
} from "../src/index.js";

const NOW = Date.UTC(2030, 0, 1, 12, 0);
const ORG = {
  timezone: "UTC",
  minRestMinutes: 600,
  roles: ["barista"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p1", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p2", name: "Bea", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
  ],
};
const SHIFT = {
  shiftId: "s1",
  role: "barista",
  start: "2030-01-08T07:00:00Z",
  end: "2030-01-08T13:00:00Z",
  capacity: 1,
  undesirable: false,
};

function op(clientSeq, type, payload) {
  return {
    clientSeq,
    hlc: { wallMs: NOW + clientSeq, counter: 0 },
    observedSeq: 0,
    type,
    payload,
  };
}

async function withStore(openStore, work) {
  const handle = await openStore();
  try {
    return await work(handle.store);
  } finally {
    await handle.close?.();
  }
}

export function runLedgerStoreContract(name, openStore, options = {}) {
  const opts = options.skip ? { skip: options.skip } : {};

  test(`${name} contract: binds clients, records outcomes and pages the log`, opts, () =>
    withStore(openStore, async (store) => {
      const ledger = createLedger({ org: ORG, store, clock: { now: () => NOW } });
      const results = await ledger.submit("m1", "dm", [
        op(1, "create_shift", SHIFT),
        op(2, "create_shift", { ...SHIFT, shiftId: "s2" }),
        op(3, "claim_shift", { shiftId: "s1", personId: "p1" }),
        op(4, "claim_shift", { shiftId: "s1", personId: "p2" }),
      ]);
      assert.deepEqual(results, [
        { clientSeq: 1, outcome: "accepted", seq: 1 },
        { clientSeq: 2, outcome: "accepted", seq: 2 },
        { clientSeq: 3, outcome: "confirmed", seq: 3 },
        { clientSeq: 4, outcome: "rejected", reason: "capacity_full" },
      ]);
      const page1 = await ledger.read(0, 2);
      const page2 = await ledger.read(2, 2);
      assert.deepEqual(page1.entries.map((entry) => entry.seq), [1, 2]);
      assert.deepEqual(page2.entries.map((entry) => entry.seq), [3]);
      assert.equal(page1.head, 3);
      assert.equal(page2.head, 3);
      assert.equal(await store.transaction((tx) => tx.clientPerson("dm")), "m1");
      assert.equal(await store.transaction((tx) => tx.lastClientSeq("dm")), 4);
    }));

  test(`${name} contract: rolls back staged writes when a transaction throws`, opts, () =>
    withStore(openStore, async (store) => {
      await assert.rejects(store.transaction(async (tx) => {
        await tx.bindClient("d-rollback", "p1");
        await tx.record({ clientId: "d-rollback", clientSeq: 1, outcome: "accepted" }, { type: "x" });
        throw new Error("rollback-test");
      }), /rollback-test/);
      const seen = await store.transaction(async (tx) => [
        await tx.clientPerson("d-rollback"),
        await tx.head(),
        await tx.lastClientSeq("d-rollback"),
        await tx.outcomeOf("d-rollback", 1),
      ]);
      assert.deepEqual(seen, [undefined, 0, 0, undefined]);
    }));

  test(`${name} contract: serializes concurrent submissions and confirms one winner`, opts, () =>
    withStore(openStore, async (store) => {
      const ledger = createLedger({ org: ORG, store, clock: { now: () => NOW } });
      await ledger.submit("m1", "dm", [op(1, "create_shift", SHIFT)]);
      const [first, second] = await Promise.all([
        ledger.submit("p1", "d1", [op(1, "claim_shift", { shiftId: "s1", personId: "p1" })]),
        ledger.submit("p2", "d2", [op(1, "claim_shift", { shiftId: "s1", personId: "p2" })]),
      ]);
      const verdicts = [first[0].reason ?? first[0].outcome, second[0].reason ?? second[0].outcome].sort();
      assert.deepEqual(verdicts, ["capacity_full", "confirmed"]);
      assert.equal((await ledger.read(0, 10)).head, 2);
      assert.equal((await ledger.state()).assignments.length, 1);
    }));

  test(`${name} contract: enforces idempotent replay, mismatches, gaps and device binding`, opts, () =>
    withStore(openStore, async (store) => {
      const ledger = createLedger({ org: ORG, store, clock: { now: () => NOW } });
      const firstOp = op(1, "create_shift", SHIFT);
      const initial = await ledger.submit("m1", "dm", [firstOp]);
      assert.deepEqual(await ledger.submit("m1", "dm", [firstOp]), initial);
      await assert.rejects(
        ledger.submit("m1", "dm", [op(1, "create_shift", { ...SHIFT, capacity: 3 })]),
        IdempotencyMismatchError,
      );
      await assert.rejects(ledger.submit("m1", "dm", [op(3, "cancel_shift", { shiftId: "s1" })]), SequenceGapError);
      await assert.rejects(ledger.submit("p1", "dm", []), DeviceBoundError);
    }));
}
