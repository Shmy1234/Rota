import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createLedger, DeviceBoundError, SequenceGapError } from "@rota/sync";
import { sqliteLedgerStore } from "../src/sqliteLedgerStore.js";

const NOW = Date.UTC(2030, 0, 1, 12);
const ORG = {
  timezone: "UTC", minRestMinutes: 600, roles: ["barista"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p1", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p2", name: "Bea", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
  ],
};
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-08T07:00:00Z",
  end: "2030-01-08T13:00:00Z", capacity: 1, undesirable: false };
const op = (clientSeq, type, payload) =>
  ({ clientSeq, hlc: { wallMs: NOW + clientSeq, counter: 0 }, observedSeq: 0, type, payload });

async function withDb(work) {
  const dir = mkdtempSync(join(tmpdir(), "rota-sqlite-"));
  try {
    return await work(join(dir, "ledger.sqlite"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const open = (file) => {
  const store = sqliteLedgerStore(file);
  return { store, ledger: createLedger({ org: ORG, store, clock: { now: () => NOW } }) };
};

test("confirmed work, rejections and bindings survive closing and reopening the database", () => withDb(async (file) => {
  const first = open(file);
  await first.ledger.submit("m1", "dm", [op(1, "create_shift", SHIFT)]);
  const won = await first.ledger.submit("p1", "d1", [op(1, "claim_shift", { shiftId: "s1", personId: "p1" })]);
  const lost = await first.ledger.submit("p2", "d2", [op(1, "claim_shift", { shiftId: "s1", personId: "p2" })]);
  const state = await first.ledger.state();
  const log = await first.ledger.read(0, 10);
  first.store.close();
  const second = open(file);
  assert.deepEqual(await second.ledger.state(), state);
  assert.deepEqual(await second.ledger.read(0, 10), log);
  assert.deepEqual(await second.ledger.submit("p2", "d2", [op(1, "claim_shift", { shiftId: "s1", personId: "p2" })]), lost);
  assert.equal(won[0].outcome, "confirmed");
  await assert.rejects(second.ledger.submit("p2", "d1", []), DeviceBoundError);
  second.store.close();
}));

test("a refused batch rolls back the database transaction", () => withDb(async (file) => {
  const { store, ledger } = open(file);
  await assert.rejects(ledger.submit("p1", "d1", [op(2, "create_shift", SHIFT)]), SequenceGapError);
  assert.deepEqual(await ledger.submit("p2", "d1", []), []);
  await assert.rejects(store.transaction((tx) => {
    tx.record({ clientId: "d1", clientSeq: 1, outcome: "accepted" }, { type: "x" });
    throw new Error("boom");
  }), /boom/);
  assert.equal(await store.transaction((tx) => tx.head()), 0);
  assert.equal(await store.transaction((tx) => tx.outcomeOf("d1", 1)), undefined);
  store.close();
}));
