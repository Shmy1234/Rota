import assert from "node:assert/strict";
import { test } from "node:test";
import { ParseError } from "@rota/core";
import {
  createLedger, DeviceBoundError, directTransport, IdempotencyMismatchError, memoryLedgerStore,
  SequenceGapError,
} from "../src/index.js";
import { runLedgerStoreContract } from "./ledgerStoreContract.js";

const NOW = Date.UTC(2030, 0, 1, 12, 0);
const DAY_MS = 86_400_000;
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

function makeLedger(options = {}) {
  const world = { nowMs: NOW };
  const store = options.store ?? memoryLedgerStore();
  const ledger = createLedger({ org: ORG, store, clock: { now: () => world.nowMs } });
  return { ledger, store, world };
}

let wall = 1;
function op(clientSeq, type, payload, overrides = {}) {
  wall += 1;
  return { clientSeq, hlc: { wallMs: NOW + wall, counter: 0 }, observedSeq: 0, type, payload, ...overrides };
}
const createShift = (clientSeq, payload = SHIFT) => op(clientSeq, "create_shift", payload);
const claim = (clientSeq, personId) => op(clientSeq, "claim_shift", { shiftId: "s1", personId });

test("outcomes are accepted, confirmed or rejected, and only the first two take a sequence number", async () => {
  const { ledger } = makeLedger();
  const results = await ledger.submit("m1", "dm", [createShift(1), claim(2, "p1"), claim(3, "p2")]);
  assert.deepEqual(results, [
    { clientSeq: 1, outcome: "accepted", seq: 1 },
    { clientSeq: 2, outcome: "confirmed", seq: 2 },
    { clientSeq: 3, outcome: "rejected", reason: "capacity_full" },
  ]);
  const { entries, head } = await ledger.read(0, 10);
  assert.equal(head, 2);
  assert.deepEqual(entries.map((entry) => [entry.seq, entry.type, entry.actorId, entry.clientId, entry.clientSeq]),
    [[1, "create_shift", "m1", "dm", 1], [2, "claim_shift", "m1", "dm", 2]]);
  assert.equal(typeof entries[0].hlc.wallMs, "number");
});

test("non-exclusive rejections use their own reasons", async () => {
  const { ledger } = makeLedger();
  const [staffCreate, ghost, third] = await ledger.submit("p1", "d1", [
    createShift(1), op(2, "set_preference", { personId: "p1", shiftId: "ghost", preference: "avoid" }),
    createShift(3),
  ]);
  assert.equal(staffCreate.reason, "forbidden");
  assert.equal(ghost.reason, "not_found");
  assert.equal(third.reason, "forbidden");
  const again = await ledger.submit("m1", "dm", [createShift(1), createShift(2)]);
  assert.deepEqual(again.map((result) => result.reason), [undefined, "duplicate"]);
});

test("state folds the ledger and has the five parts", async () => {
  const { ledger } = makeLedger();
  await ledger.submit("m1", "dm", [createShift(1), claim(2, "p1")]);
  const state = await ledger.state();
  assert.deepEqual(Object.keys(state).sort(), ["assignments", "availability", "preferences", "shifts", "swaps"]);
  assert.deepEqual(state.assignments, [{ shiftId: "s1", personId: "p1" }]);
});

test("resubmitting returns the stored outcomes and changes nothing", async () => {
  const { ledger } = makeLedger();
  const batch = [createShift(1), claim(2, "p1"), claim(3, "p2")];
  const first = await ledger.submit("m1", "dm", batch);
  const second = await ledger.submit("m1", "dm", batch);
  assert.deepEqual(second, first);
  assert.equal((await ledger.read(0, 10)).head, 2);
  const mixed = await ledger.submit("m1", "dm", [...batch, op(4, "cancel_shift", { shiftId: "s1" })]);
  assert.deepEqual(mixed.slice(0, 3), first);
  assert.equal(mixed[3].outcome, "confirmed");
});

test("the same sequence number with different content is an idempotency mismatch", async () => {
  const { ledger } = makeLedger();
  await ledger.submit("m1", "dm", [createShift(1)]);
  const changed = createShift(1, { ...SHIFT, capacity: 5 });
  await assert.rejects(ledger.submit("m1", "dm", [changed]), IdempotencyMismatchError);
});

test("a sequence gap is refused and nothing in the batch is processed", async () => {
  const { ledger } = makeLedger();
  await assert.rejects(ledger.submit("m1", "dm", [createShift(1), claim(3, "p1")]), SequenceGapError);
  await assert.rejects(ledger.submit("m1", "dm", [claim(2, "p1")]), SequenceGapError);
  assert.equal((await ledger.read(0, 10)).head, 0);
  assert.equal((await ledger.submit("m1", "dm", [createShift(1)]))[0].seq, 1);
});

test("a malformed operation refuses the whole batch", async () => {
  const { ledger } = makeLedger();
  const bad = op(2, "claim_shift", { shiftId: "s1" });
  await assert.rejects(ledger.submit("m1", "dm", [createShift(1), bad]), ParseError);
  await assert.rejects(ledger.submit("m1", "dm", [{ ...createShift(1), hlc: { wallMs: -1, counter: 0 } }]), ParseError);
  assert.equal((await ledger.read(0, 10)).head, 0);
  assert.deepEqual(await ledger.state(), await makeLedger().ledger.state());
});

test("a client id belongs to the first person who uses it", async () => {
  const { ledger } = makeLedger();
  await ledger.submit("p1", "shared", [op(1, "set_availability", { personId: "p1", date: "2030-01-08", windows: [] })]);
  await assert.rejects(ledger.submit("p2", "shared", [op(1, "set_availability", { personId: "p2", date: "2030-01-08", windows: [] })]),
    DeviceBoundError);
  await assert.rejects(ledger.submit("p2", "shared", []), DeviceBoundError);
});

test("operations are processed in the order made within a batch", async () => {
  const { ledger } = makeLedger();
  const wider = { ...SHIFT, shiftId: "s2", capacity: 2 };
  const results = await ledger.submit("m1", "dm", [createShift(1, wider),
    op(2, "assign", { shiftId: "s2", personId: "p1" }), op(3, "assign", { shiftId: "s2", personId: "p2" })]);
  assert.deepEqual(results.map((result) => result.outcome), ["accepted", "confirmed", "confirmed"]);
});

test("a timestamp more than 24 hours ahead of the ledger clock is invalid", async () => {
  const { ledger } = makeLedger();
  const stamp = (wallMs) => ({ hlc: { wallMs, counter: 0 } });
  const [atLimit, past] = await ledger.submit("m1", "dm", [
    { ...createShift(1), ...stamp(NOW + DAY_MS) }, { ...createShift(2, { ...SHIFT, shiftId: "s2" }), ...stamp(NOW + DAY_MS + 1) }]);
  assert.equal(atLimit.outcome, "accepted");
  assert.deepEqual([past.outcome, past.reason], ["rejected", "invalid"]);
});

test("exclusive actions are checked with the ledger clock", async () => {
  const { ledger, world } = makeLedger();
  await ledger.submit("m1", "dm", [createShift(1)]);
  world.nowMs = Date.parse(SHIFT.start);
  const [late] = await ledger.submit("p1", "d1", [claim(1, "p1")]);
  assert.deepEqual([late.outcome, late.reason], ["rejected", "shift_started"]);
});

test("concurrent submissions are processed one at a time", async () => {
  const { ledger } = makeLedger();
  await ledger.submit("m1", "dm", [createShift(1)]);
  const [a, b] = await Promise.all([
    ledger.submit("p1", "d1", [claim(1, "p1")]), ledger.submit("p2", "d2", [claim(1, "p2")])]);
  const outcomes = [a[0], b[0]].map((result) => result.reason ?? result.outcome).sort();
  assert.deepEqual(outcomes, ["capacity_full", "confirmed"]);
  assert.equal((await ledger.read(0, 10)).head, 2);
});

test("read pages through the log after a position", async () => {
  const { ledger } = makeLedger();
  const shifts = [1, 2, 3, 4, 5].map((n) => createShift(n, { ...SHIFT, shiftId: `s${n}` }));
  await ledger.submit("m1", "dm", shifts);
  const first = await ledger.read(0, 2);
  const second = await ledger.read(first.entries.at(-1).seq, 2);
  const last = await ledger.read(4, 10);
  assert.deepEqual([first.entries.map((e) => e.seq), second.entries.map((e) => e.seq), last.entries.map((e) => e.seq)],
    [[1, 2], [3, 4], [5]]);
  assert.deepEqual([first.head, second.head, last.head], [5, 5, 5]);
  assert.deepEqual((await ledger.read(5, 10)).entries, []);
});

test("a new ledger on the same store keeps the state, the outcomes and the device bindings", async () => {
  const { ledger, store } = makeLedger();
  const batch = [createShift(1), claim(2, "p1")];
  const first = await ledger.submit("m1", "dm", batch);
  const { ledger: restarted } = makeLedger({ store });
  assert.deepEqual(await restarted.state(), await ledger.state());
  assert.deepEqual(await restarted.submit("m1", "dm", batch), first);
  await assert.rejects(restarted.submit("p1", "dm", []), DeviceBoundError);
  const [next] = await restarted.submit("m1", "dm", [op(3, "cancel_shift", { shiftId: "s1" })]);
  assert.equal(next.seq, 3);
});

test("the direct transport pushes and pulls through the ledger as one person", async () => {
  const { ledger } = makeLedger();
  const transport = directTransport(ledger, "m1");
  const results = await transport.push("dm", [createShift(1)]);
  assert.equal(results[0].seq, 1);
  assert.deepEqual((await transport.pull(0, 10)).head, 1);
});

test("a journaled store replays its events into the same log and outcomes", async () => {
  const events = [];
  const journal = { events: [], append: (event) => events.push(structuredClone(event)) };
  const { ledger } = makeLedger({ store: memoryLedgerStore(journal) });
  const batch = [createShift(1), claim(2, "p1"), claim(3, "p2")];
  const first = await ledger.submit("m1", "dm", batch);
  const restored = makeLedger({ store: memoryLedgerStore({ events, append: () => undefined }) });
  assert.deepEqual(await restored.ledger.read(0, 10), await ledger.read(0, 10));
  assert.deepEqual(await restored.ledger.state(), await ledger.state());
  assert.deepEqual(await restored.ledger.submit("m1", "dm", [batch[0]]), [first[0]]);
});

test("empty batches bind the device and out-of-order or duplicate batch sequences are refused", async () => {
  const { ledger } = makeLedger();
  assert.deepEqual(await ledger.submit("p1", "d1", []), []);
  await assert.rejects(ledger.submit("p2", "d1", []), DeviceBoundError);
  await assert.rejects(ledger.submit("m1", "dm", [createShift(2), claim(1, "p1")]), SequenceGapError);
  await assert.rejects(ledger.submit("m1", "dm", [createShift(1), createShift(1)]), SequenceGapError);
  assert.equal((await ledger.read(99, 10)).head, 0);
  assert.deepEqual((await ledger.read(99, 10)).entries, []);
});

test("journal replay preserves multi-client rejections, idempotency, and device bindings", async () => {
  const events = [];
  const journal = { events: [], append: (event) => events.push(structuredClone(event)) };
  const { ledger } = makeLedger({ store: memoryLedgerStore(journal) });
  await ledger.submit("m1", "dm", [createShift(1)]);
  const c1 = await ledger.submit("p1", "d1", [claim(1, "p1")]);
  const p2Claim = claim(1, "p2");
  const c2 = await ledger.submit("p2", "d2", [p2Claim]);
  assert.equal(c1[0].outcome, "confirmed");
  assert.deepEqual([c2[0].outcome, c2[0].reason], ["rejected", "capacity_full"]);

  const restored = makeLedger({ store: memoryLedgerStore({ events, append: () => undefined }) }).ledger;
  assert.deepEqual(await restored.state(), await ledger.state());
  assert.deepEqual(await restored.submit("p2", "d2", [p2Claim]), c2);
  await assert.rejects(restored.submit("p1", "d2", []), DeviceBoundError);
});

test("a rejected first batch with a sequence gap leaves no device binding and no journal events", async () => {
  const events = [];
  const journal = { events: [], append: (event) => events.push(structuredClone(event)) };
  const { ledger } = makeLedger({ store: memoryLedgerStore(journal) });
  await assert.rejects(ledger.submit("p1", "d1", [createShift(2)]), SequenceGapError);
  assert.deepEqual(events, []);
  assert.deepEqual(await ledger.submit("p2", "d1", []), []);
  assert.deepEqual(events, [{ bind: ["d1", "p2"] }]);
});

test("a throwing transaction rolls back every change it staged", async () => {
  const events = [];
  const store = memoryLedgerStore({ events: [], append: (event) => events.push(event) });
  const failure = new Error("boom");
  await assert.rejects(store.transaction((tx) => {
    tx.bindClient("d9", "p1");
    tx.record({ clientId: "d9", clientSeq: 1, outcome: "accepted" }, { type: "x" });
    throw failure;
  }), failure);
  const seen = await store.transaction((tx) => [tx.clientPerson("d9"), tx.head(), tx.lastClientSeq("d9"),
    tx.outcomeOf("d9", 1)]);
  assert.deepEqual(seen, [undefined, 0, 0, undefined]);
  assert.deepEqual(events, []);
});

test("an offline accept and an offline withdrawal of one swap settle on one durable winner", async () => {
  const events = [];
  const journal = { events: [], append: (event) => events.push(structuredClone(event)) };
  const { ledger } = makeLedger({ store: memoryLedgerStore(journal) });
  const second = { ...SHIFT, shiftId: "s2", start: "2030-01-09T07:00:00Z", end: "2030-01-09T13:00:00Z" };
  await ledger.submit("m1", "dm", [createShift(1), createShift(2, second),
    op(3, "assign", { shiftId: "s1", personId: "p1" }), op(4, "assign", { shiftId: "s2", personId: "p2" })]);
  await ledger.submit("p1", "d1", [op(1, "propose_swap",
    { swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: "s2" })]);
  const withdraw = op(5, "withdraw_swap", { swapId: "w1" });
  const accept = op(1, "accept_swap", { swapId: "w1" });
  const [won] = await ledger.submit("p2", "d2", [accept]);
  const [lost] = await ledger.submit("m1", "dm", [withdraw]);
  assert.equal(won.outcome, "confirmed");
  assert.deepEqual([lost.outcome, lost.reason], ["rejected", "swap_closed"]);
  const state = await ledger.state();
  const restored = makeLedger({ store: memoryLedgerStore({ events, append: () => undefined }) }).ledger;
  assert.deepEqual(await restored.state(), state);
  assert.deepEqual(await restored.submit("m1", "dm", [withdraw]), [lost]);
  assert.deepEqual(await restored.submit("p2", "d2", [accept]), [won]);
});

test("a journal with commit receives each transaction as one call", async () => {
  const commits = [];
  const store = memoryLedgerStore({ events: [], commit: (events) => commits.push(structuredClone(events)) });
  const { ledger } = makeLedger({ store });
  await ledger.submit("m1", "dm", [createShift(1), claim(2, "p1")]);
  await ledger.read(0, 10);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].length, 3);
});

test("a failing journal commit rejects the batch and leaves memory unchanged", async () => {
  const store = memoryLedgerStore({ events: [], commit: () => { throw new Error("disk full"); } });
  const { ledger } = makeLedger({ store });
  await assert.rejects(ledger.submit("m1", "dm", [createShift(1)]), /disk full/);
  assert.equal((await ledger.read(0, 10)).head, 0);
  assert.deepEqual(await ledger.state(), await makeLedger().ledger.state());
});

runLedgerStoreContract("memoryLedgerStore", () => ({ store: memoryLedgerStore() }));
