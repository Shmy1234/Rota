import assert from "node:assert/strict";
import { test } from "node:test";
import { assertConverged } from "./support/assertions.js";
import { NetworkDown, normalize, readWholeLog } from "./support/devices.js";
import {
  availabilityOf,
  claimOf,
  CLOSE,
  CLOSE_ID,
  engineWorld,
  MINUTE_MS,
  START_MS,
  withCloseShift,
} from "./support/engine.js";
import {
  fullDayWindows,
  MANAGER_ID,
  minuteInstant,
  shiftOperation,
  template,
} from "./support/fixture.js";
import { pendingUntil } from "./support/pending.js";

const pending = (timeout = 60_000) => pendingUntil("Milestone 1", { timeout });

test("an offline claim stays pending until the ledger confirms it", pending(), async () => {
  const { staff } = await withCloseShift(["p03"]);
  const [cal] = staff;
  cal.faults.online = false;
  const { clientSeq } = await cal.submit(claimOf("p03"));
  assertOnlyPending(cal, clientSeq);
  await assert.rejects(cal.sync(), NetworkDown);
  assertOnlyPending(cal, clientSeq);
  cal.faults.online = true;
  await cal.sync();
  const view = normalize(cal.replica.view());
  assert.equal(cal.replica.status(clientSeq).status, "confirmed");
  assert.deepEqual(view.confirmed.assignments, [{ shiftId: CLOSE_ID, personId: "p03" }]);
  assert.deepEqual(view.local.assignments, [{ shiftId: CLOSE_ID, personId: "p03" }]);
  assert.deepEqual(view.pending, []);
});

function assertOnlyPending(device, clientSeq) {
  const view = normalize(device.replica.view());
  assert.equal(device.replica.status(clientSeq).status, "pending");
  assert.deepEqual(view.pending, [{ clientSeq, ...claimOf("p03") }]);
  assert.deepEqual(view.confirmed.assignments, []);
  assert.deepEqual(view.local.assignments, []);
}

test("two offline claims for the last slot confirm exactly one", pending(), async () => {
  const { staff, ledger, manager } = await withCloseShift(["p03", "p04"]);
  for (const device of staff) device.faults.online = false;
  const receipts = [];
  for (const device of staff) receipts.push(await device.submit(claimOf(device.personId)));
  for (const device of staff) device.faults.online = true;
  await Promise.all(staff.map((device) => device.sync()));
  for (const device of [...staff, manager]) await device.sync();
  const outcomes = staff.map((device, index) => device.replica.status(receipts[index].clientSeq));
  assert.deepEqual(outcomes.map((outcome) => outcome.status).sort(), ["confirmed", "rejected"]);
  const loser = staff[outcomes.findIndex((outcome) => outcome.status === "rejected")];
  const lost = outcomes.find((outcome) => outcome.status === "rejected");
  assert.equal(lost.reason, "capacity_full");
  assert.deepEqual(normalize(loser.replica.view().rejected), [
    { clientSeq: 1, ...claimOf(loser.personId), reason: "capacity_full" },
  ]);
  assert.equal((await ledger.state()).assignments.length, 1);
  assertConverged([...staff, manager], await ledger.state(), "last slot");
});

test("resubmitting after a lost response changes nothing", pending(), async () => {
  const { staff, ledger } = await withCloseShift(["p03"]);
  const [cal] = staff;
  cal.faults.loseNextResponse = true;
  const { clientSeq } = await cal.submit(claimOf("p03"));
  await assert.rejects(cal.sync(), NetworkDown);
  assert.equal(cal.replica.status(clientSeq).status, "pending");
  const before = normalize(await readWholeLog(ledger));
  await cal.sync();
  const status = cal.replica.status(clientSeq);
  assert.equal(status.status, "confirmed");
  assert.deepEqual(normalize(await readWholeLog(ledger)), before);
  const mine = before.filter((entry) => entry.clientId === cal.clientId);
  assert.deepEqual(
    mine.map((entry) => [entry.clientSeq, entry.seq]),
    [[clientSeq, status.seq]],
  );
  const again = await ledger.submit("p03", cal.clientId, cal.faults.sent);
  assert.deepEqual(normalize(again), [{ clientSeq, outcome: "confirmed", seq: status.seq }]);
  assert.deepEqual(normalize(await readWholeLog(ledger)), before);
});

test("pending operations survive a replica restart", pending(), async () => {
  const { sync, device } = await withCloseShift([]);
  const store = sync.memoryReplicaStore();
  const first = await device("p03", { store, clientId: "phone-p03" });
  await first.sync();
  first.faults.online = false;
  await first.submit(availabilityOf("p03", "2030-01-07", fullDayWindows("2030-01-07")));
  await first.submit(claimOf("p03"));
  const second = await device("p03", { store, clientId: "phone-p03" });
  assert.deepEqual(normalize(second.replica.view()), normalize(first.replica.view()));
  const preference = { personId: "p03", shiftId: CLOSE_ID, preference: "prefer" };
  const { clientSeq } = await second.submit({ type: "set_preference", payload: preference });
  assert.equal(clientSeq, 3);
  await second.sync();
  const statuses = [1, 2, 3].map((seq) => second.replica.status(seq).status);
  assert.deepEqual(statuses, ["accepted", "confirmed", "accepted"]);
});

test("a causally later edit wins despite clock skew", pending(), async () => {
  const { device, ledger } = await engineWorld();
  const manager = await device(MANAGER_ID, { skewMs: 120 * MINUTE_MS });
  const cal = await device("p03", { skewMs: -120 * MINUTE_MS });
  const date = "2030-01-08";
  const managersChoice = [{ start: "2030-01-08T06:00:00Z", end: "2030-01-08T12:00:00Z" }];
  const calsChoice = [{ start: "2030-01-08T12:00:00Z", end: "2030-01-08T22:00:00Z" }];
  await manager.submit(availabilityOf("p03", date, managersChoice));
  await manager.sync();
  await cal.sync();
  await cal.submit(availabilityOf("p03", date, calsChoice));
  await cal.sync();
  await manager.sync();
  const state = normalize(await ledger.state());
  assert.deepEqual(state.availability.p03[date], calsChoice);
  assertConverged([manager, cal], state, "skewed clocks");
});

const SWAP_A = "2030-01-08-bar-am";

const SWAP_B = "2030-01-09-bar-pm";

const ORIGINAL_SWAP_ASSIGNMENTS = [
  { shiftId: SWAP_A, personId: "p03" },
  { shiftId: SWAP_B, personId: "p04" },
];

async function swapScene() {
  const scene = await engineWorld();
  const manager = await scene.device(MANAGER_ID);
  await manager.submit(shiftOperation("2030-01-08", template("bar-am")));
  await manager.submit(shiftOperation("2030-01-09", template("bar-pm")));
  for (const assignment of ORIGINAL_SWAP_ASSIGNMENTS) {
    await manager.submit({ type: "assign", payload: assignment });
  }
  await manager.sync();
  const cal = await scene.device("p03");
  const dee = await scene.device("p04");
  const proposal = { swapId: "w1", shiftId: SWAP_A, toPersonId: "p04", counterShiftId: SWAP_B };
  await cal.sync();
  await cal.submit({ type: "propose_swap", payload: proposal });
  await cal.sync();
  await dee.sync();
  return { ...scene, manager, cal, dee };
}

async function swapRace(syncOrder) {
  const { ledger, cal, dee } = await swapScene();
  const devices = { p03: cal, p04: dee };
  const withdraw = await cal.submit({ type: "withdraw_swap", payload: { swapId: "w1" } });
  const accept = await dee.submit({ type: "accept_swap", payload: { swapId: "w1" } });
  for (const personId of syncOrder) await devices[personId].sync();
  const acceptStatus = dee.replica.status(accept.clientSeq);
  const withdrawStatus = cal.replica.status(withdraw.clientSeq);
  return {
    statuses: { accept: acceptStatus.status, withdraw: withdrawStatus.status },
    reasons: { accept: acceptStatus.reason, withdraw: withdrawStatus.reason },
    state: normalize(await ledger.state()),
  };
}

async function swapAfterUnassign() {
  const { ledger, manager, dee } = await swapScene();
  await manager.submit({ type: "unassign", payload: ORIGINAL_SWAP_ASSIGNMENTS[0] });
  await manager.sync();
  const accept = await dee.submit({ type: "accept_swap", payload: { swapId: "w1" } });
  await dee.sync();
  const { status, reason } = dee.replica.status(accept.clientSeq);
  return { outcome: { status, reason }, state: normalize(await ledger.state()) };
}

test("a swap is accepted atomically or not at all", pending(), async () => {
  const acceptFirst = await swapRace(["p04", "p03"]);
  assert.deepEqual(acceptFirst.statuses, { accept: "confirmed", withdraw: "rejected" });
  assert.equal(acceptFirst.reasons.withdraw, "swap_closed");
  assert.deepEqual(acceptFirst.state.assignments, [
    { shiftId: SWAP_A, personId: "p04" },
    { shiftId: SWAP_B, personId: "p03" },
  ]);
  assert.equal(acceptFirst.state.swaps.w1.status, "accepted");
  const withdrawFirst = await swapRace(["p03", "p04"]);
  assert.deepEqual(withdrawFirst.statuses, { accept: "rejected", withdraw: "confirmed" });
  assert.equal(withdrawFirst.reasons.accept, "swap_closed");
  assert.deepEqual(withdrawFirst.state.assignments, ORIGINAL_SWAP_ASSIGNMENTS);
  assert.equal(withdrawFirst.state.swaps.w1.status, "withdrawn");
  const unassigned = await swapAfterUnassign();
  assert.deepEqual(unassigned.outcome, { status: "rejected", reason: "not_assigned" });
  assert.deepEqual(unassigned.state.assignments, [{ shiftId: SWAP_B, personId: "p04" }]);
  assert.equal(unassigned.state.swaps.w1.status, "open");
});

test("an exclusive action on a started shift is rejected", pending(), async () => {
  const { world, device, ledger } = await engineWorld();
  const manager = await device(MANAGER_ID);
  const start = minuteInstant(START_MS + 30 * MINUTE_MS);
  const end = minuteInstant(START_MS + 270 * MINUTE_MS);
  const early = { shiftId: "early", role: "barista", start, end, capacity: 2, undesirable: false };
  await manager.submit({ type: "create_shift", payload: early });
  await manager.sync();
  const dee = await device("p04");
  const cal = await device("p03");
  await dee.sync();
  await cal.sync();
  await dee.submit(claimOf("p04", "early"));
  await dee.sync();
  cal.faults.online = false;
  const late = await cal.submit(claimOf("p03", "early"));
  world.nowMs += 60 * MINUTE_MS;
  cal.faults.online = true;
  await cal.sync();
  assert.equal(dee.replica.status(1).status, "confirmed");
  const outcome = cal.replica.status(late.clientSeq);
  assert.deepEqual([outcome.status, outcome.reason], ["rejected", "shift_started"]);
  assert.deepEqual(normalize((await ledger.state()).assignments), [
    { shiftId: "early", personId: "p04" },
  ]);
});

const REASON_SCENARIO = [
  ["2030-01-08-bar-am", "confirmed"],
  ["mid", "rejected", "overlap"],
  ["2030-01-07-close", "rejected", "min_rest"],
  ["2030-01-09-open", "rejected", "not_qualified"],
  ["2030-01-10-bar-am", "confirmed"],
  ["2030-01-12-bar-pm", "rejected", "max_hours"],
  ["2030-01-08-bar-am", "rejected", "already_assigned"],
  ["2030-01-13-bar-pm", "rejected", "shift_cancelled"],
  ["ghost", "rejected", "not_found"],
];

async function reasonScene() {
  const scene = await engineWorld();
  const manager = await scene.device(MANAGER_ID);
  const created = [
    shiftOperation("2030-01-07", template("close")),
    shiftOperation("2030-01-08", template("bar-am")),
    shiftOperation("2030-01-09", template("open")),
    shiftOperation("2030-01-10", template("bar-am")),
    shiftOperation("2030-01-12", template("bar-pm")),
    shiftOperation("2030-01-13", template("bar-pm")),
  ];
  for (const operation of created) await manager.submit(operation);
  const mid = { ...created[1].payload, shiftId: "mid", start: "2030-01-08T10:00:00Z" };
  await manager.submit({ type: "create_shift", payload: { ...mid, end: "2030-01-08T16:00:00Z" } });
  await manager.submit({ type: "cancel_shift", payload: { shiftId: "2030-01-13-bar-pm" } });
  await manager.sync();
  return scene;
}

test("each broken rule is rejected with its own reason", pending(), async () => {
  const { device } = await reasonScene();
  const cal = await device("p03");
  await cal.sync();
  for (const [shiftId] of REASON_SCENARIO) await cal.submit(claimOf("p03", shiftId));
  await cal.sync();
  const outcomes = REASON_SCENARIO.map(([shiftId], index) => {
    const { status, reason } = cal.replica.status(index + 1);
    return reason === undefined ? [shiftId, status] : [shiftId, status, reason];
  });
  assert.deepEqual(outcomes, REASON_SCENARIO);
});

test("operations from one device are processed in the order made", pending(), async () => {
  const { device, ledger } = await engineWorld();
  const manager = await device(MANAGER_ID);
  manager.faults.online = false;
  await manager.submit(CLOSE);
  const wider = { ...CLOSE.payload, shiftId: "close-2", capacity: 2 };
  await manager.submit({ type: "create_shift", payload: wider });
  await manager.submit({ type: "assign", payload: { shiftId: "close-2", personId: "p03" } });
  await manager.submit({ type: "assign", payload: { shiftId: "close-2", personId: "p04" } });
  manager.faults.online = true;
  await manager.sync();
  const statuses = [1, 2, 3, 4].map((seq) => manager.replica.status(seq).status);
  assert.deepEqual(statuses, ["accepted", "accepted", "confirmed", "confirmed"]);
  assert.deepEqual(normalize((await ledger.state()).assignments), [
    { shiftId: "close-2", personId: "p03" },
    { shiftId: "close-2", personId: "p04" },
  ]);
});
