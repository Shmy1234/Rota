import assert from "node:assert/strict";
import { test } from "node:test";
import { toState } from "../src/index.js";
import { after, makeOrg, modelWith, outcome, shiftPayload } from "./helpers.js";

const ORG = makeOrg();
const X = shiftPayload("x", "2030-01-08T07:00:00Z", "2030-01-08T13:00:00Z");
const Y = shiftPayload("y", "2030-01-09T07:00:00Z", "2030-01-09T13:00:00Z");
const PROPOSAL = { swapId: "w1", shiftId: "x", toPersonId: "p2", counterShiftId: "y" };

function scene(extra = [], proposal = PROPOSAL) {
  return modelWith(ORG, [
    ["m1", "create_shift", X], ["m1", "create_shift", Y],
    ["m1", "assign", { shiftId: "x", personId: "p1" }], ["m1", "assign", { shiftId: "y", personId: "p2" }],
    ["p1", "propose_swap", proposal], ...extra,
  ]);
}
const swap = { swapId: "w1" };

test("accepting exchanges both assignments in one step and closes the swap", () => {
  const state = toState(after(scene(), ORG, "p2", "accept_swap", swap));
  assert.deepEqual(state.assignments, [{ shiftId: "x", personId: "p2" }, { shiftId: "y", personId: "p1" }]);
  assert.equal(state.swaps.w1.status, "accepted");
});

test("a swap without a return shift gives the shift away", () => {
  const model = scene([], { ...PROPOSAL, counterShiftId: null });
  const state = toState(after(model, ORG, "p2", "accept_swap", swap));
  assert.deepEqual(state.assignments, [{ shiftId: "x", personId: "p2" }, { shiftId: "y", personId: "p2" }]);
});

test("only the counterparty accepts or declines, and the proposer or a manager withdraws", () => {
  for (const type of ["accept_swap", "decline_swap"]) {
    for (const actor of ["p1", "p3", "m1", "zz"]) assert.equal(outcome(scene(), ORG, actor, type, swap), "forbidden");
  }
  assert.equal(outcome(scene(), ORG, "p3", "withdraw_swap", swap), "forbidden");
  assert.equal(outcome(scene(), ORG, "p2", "withdraw_swap", swap), "forbidden");
  assert.equal(outcome(scene(), ORG, "p1", "withdraw_swap", swap), "ok");
  assert.equal(outcome(scene(), ORG, "m1", "withdraw_swap", swap), "ok");
  assert.equal(outcome(scene(), ORG, "p2", "decline_swap", swap), "ok");
});

test("an unknown swap is not found", () => {
  for (const type of ["accept_swap", "decline_swap", "withdraw_swap"]) {
    assert.equal(outcome(scene(), ORG, "p2", type, { swapId: "ghost" }), "not_found");
  }
});

test("decline and withdraw change only the status", () => {
  const declined = toState(after(scene(), ORG, "p2", "decline_swap", swap));
  assert.equal(declined.swaps.w1.status, "declined");
  assert.deepEqual(declined.assignments, toState(scene()).assignments);
  assert.equal(toState(after(scene(), ORG, "p1", "withdraw_swap", swap)).swaps.w1.status, "withdrawn");
});

test("exactly one of accept, decline and withdraw wins", () => {
  const accepted = after(scene(), ORG, "p2", "accept_swap", swap);
  const withdrawn = after(scene(), ORG, "p1", "withdraw_swap", swap);
  const declined = after(scene(), ORG, "p2", "decline_swap", swap);
  assert.equal(outcome(accepted, ORG, "p1", "withdraw_swap", swap), "swap_closed");
  assert.equal(outcome(withdrawn, ORG, "p2", "accept_swap", swap), "swap_closed");
  assert.equal(outcome(declined, ORG, "p2", "accept_swap", swap), "swap_closed");
  assert.equal(outcome(declined, ORG, "p1", "withdraw_swap", swap), "swap_closed");
  assert.equal(outcome(withdrawn, ORG, "p2", "decline_swap", swap), "swap_closed");
});

test("accepting fails with not_assigned when a held shift was removed, leaving the swap open", () => {
  const model = scene([["m1", "unassign", { shiftId: "x", personId: "p1" }]]);
  assert.equal(outcome(model, ORG, "p2", "accept_swap", swap), "not_assigned");
  const other = scene([["m1", "unassign", { shiftId: "y", personId: "p2" }]]);
  assert.equal(outcome(other, ORG, "p2", "accept_swap", swap), "not_assigned");
  assert.equal(toState(model).swaps.w1.status, "open");
});

test("cancelled and started shifts close the swap for acceptance", () => {
  const cancelled = scene([["m1", "cancel_shift", { shiftId: "y" }]]);
  assert.equal(outcome(cancelled, ORG, "p2", "accept_swap", swap), "shift_cancelled");
  assert.equal(outcome(scene(), ORG, "p2", "accept_swap", swap, Date.parse(X.start)), "shift_started");
  assert.equal(outcome(scene(), ORG, "p2", "accept_swap", swap, Date.parse(Y.start)), "shift_started");
});

test("the person receiving a shift must not already hold it", () => {
  const model = scene([["m1", "assign", { shiftId: "x", personId: "p2" }]]);
  assert.equal(outcome(model, ORG, "p2", "accept_swap", swap), "already_assigned");
});

test("both people must be qualified for what they receive", () => {
  const opener = { ...Y, shiftId: "o", role: "opener" };
  const model = modelWith(ORG, [
    ["m1", "create_shift", X], ["m1", "create_shift", opener],
    ["m1", "assign", { shiftId: "x", personId: "p2" }], ["m1", "assign", { shiftId: "o", personId: "p1" }],
    ["p2", "propose_swap", { swapId: "w1", shiftId: "x", toPersonId: "p1", counterShiftId: "o" }]]);
  assert.equal(outcome(model, ORG, "p1", "accept_swap", swap), "not_qualified");
});

test("the rules apply to both people after the exchange", () => {
  const clash = shiftPayload("z", "2030-01-09T10:00:00Z", "2030-01-09T16:00:00Z");
  const proposerSide = modelWith(ORG, [
    ["m1", "create_shift", X], ["m1", "create_shift", Y], ["m1", "create_shift", clash],
    ["m1", "assign", { shiftId: "x", personId: "p1" }], ["m1", "assign", { shiftId: "y", personId: "p2" }],
    ["m1", "assign", { shiftId: "z", personId: "p1" }],
    ["p1", "propose_swap", PROPOSAL]]);
  assert.equal(outcome(proposerSide, ORG, "p2", "accept_swap", swap), "overlap");
  const clashWithX = shiftPayload("q", "2030-01-08T10:00:00Z", "2030-01-08T16:00:00Z");
  const receiverSide = scene([["m1", "create_shift", clashWithX], ["m1", "assign", { shiftId: "q", personId: "p2" }]]);
  assert.equal(outcome(receiverSide, ORG, "p2", "accept_swap", swap), "overlap");
  const tight = shiftPayload("t", "2030-01-08T18:00:00Z", "2030-01-08T19:00:00Z");
  const restless = scene([["m1", "create_shift", tight], ["m1", "assign", { shiftId: "t", personId: "p2" }]]);
  assert.equal(outcome(restless, ORG, "p2", "accept_swap", swap), "min_rest");
});

test("weekly hours of the receiver are checked after the exchange", () => {
  const model = modelWith(ORG, [
    ["m1", "create_shift", X], ["m1", "create_shift", Y],
    ["m1", "assign", { shiftId: "x", personId: "p1" }], ["m1", "assign", { shiftId: "y", personId: "p3" }],
    ["p1", "propose_swap", { swapId: "w1", shiftId: "x", toPersonId: "p3", counterShiftId: null }]]);
  assert.equal(outcome(model, ORG, "p3", "accept_swap", swap), "max_hours");
});

test("a failed acceptance never applies half of the exchange", () => {
  const model = scene([["m1", "cancel_shift", { shiftId: "y" }]]);
  const result = outcome(model, ORG, "p2", "accept_swap", swap);
  assert.equal(result, "shift_cancelled");
  assert.deepEqual(toState(model).assignments, [{ shiftId: "x", personId: "p1" }]);
});

test("two-way swap calculates weekly hours net of the released shift", () => {
  const m = modelWith(ORG, [
    ["m1", "create_shift", X],
    ["m1", "create_shift", Y],
    ["m1", "assign", { shiftId: "x", personId: "p3" }],
    ["m1", "assign", { shiftId: "y", personId: "p2" }],
    ["p3", "propose_swap", { swapId: "w1", shiftId: "x", toPersonId: "p2", counterShiftId: "y" }],
  ]);
  const accepted = after(m, ORG, "p2", "accept_swap", swap);
  assert.deepEqual(toState(accepted).assignments, [
    { shiftId: "x", personId: "p2" },
    { shiftId: "y", personId: "p3" },
  ]);
});

test("competing swaps for the same shift allow only the first acceptance and leave state intact", () => {
  const z = shiftPayload("z", "2030-01-10T07:00:00Z", "2030-01-10T13:00:00Z");
  const model = modelWith(ORG, [
    ["m1", "create_shift", X],
    ["m1", "create_shift", Y],
    ["m1", "create_shift", z],
    ["m1", "assign", { shiftId: "x", personId: "p1" }],
    ["m1", "assign", { shiftId: "y", personId: "p2" }],
    ["m1", "assign", { shiftId: "z", personId: "p3" }],
    ["p1", "propose_swap", { swapId: "w1", shiftId: "x", toPersonId: "p2", counterShiftId: "y" }],
    ["p1", "propose_swap", { swapId: "w2", shiftId: "x", toPersonId: "p3", counterShiftId: "z" }],
  ]);
  const firstAccepted = after(model, ORG, "p2", "accept_swap", { swapId: "w1" });
  assert.equal(outcome(firstAccepted, ORG, "p3", "accept_swap", { swapId: "w2" }), "not_assigned");
  const finalState = toState(firstAccepted);
  assert.equal(finalState.swaps.w1.status, "accepted");
  assert.equal(finalState.swaps.w2.status, "open");
  assert.deepEqual(finalState.assignments, [
    { shiftId: "x", personId: "p2" },
    { shiftId: "y", personId: "p1" },
    { shiftId: "z", personId: "p3" },
  ]);
});

test("cancelling the offered shift rejects swap acceptance with shift_cancelled", () => {
  const model = scene([["m1", "cancel_shift", { shiftId: "x" }]]);
  assert.equal(outcome(model, ORG, "p2", "accept_swap", swap), "shift_cancelled");
});
