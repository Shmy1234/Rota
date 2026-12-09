import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyModel, replayEntry, toState } from "../src/index.js";
import { after, entry, makeOrg, modelWith, outcome, shiftPayload } from "./helpers.js";

const ORG = makeOrg();
const AM = shiftPayload("am", "2030-01-07T07:00:00Z", "2030-01-07T13:00:00Z");
const base = () => modelWith(ORG, [["m1", "create_shift", AM]]);
const claim = (personId, shiftId = "am") => ({ shiftId, personId });

test("a claim for oneself is confirmed and assignments stay sorted", () => {
  const model = modelWith(ORG, [["m1", "create_shift", AM],
    ["m1", "create_shift", shiftPayload("al", "2030-01-08T07:00:00Z", "2030-01-08T13:00:00Z")]]);
  const claimed = after(after(after(model, ORG, "p2", "claim_shift", claim("p2")), ORG, "p1", "claim_shift", claim("p1")),
    ORG, "p1", "claim_shift", claim("p1", "al"));
  assert.deepEqual(toState(claimed).assignments, [
    { shiftId: "al", personId: "p1" }, { shiftId: "am", personId: "p1" }, { shiftId: "am", personId: "p2" }]);
});

test("staff claim only for themselves and cannot assign, unassign or cancel", () => {
  assert.equal(outcome(base(), ORG, "p1", "claim_shift", claim("p2")), "forbidden");
  assert.equal(outcome(base(), ORG, "p1", "assign", claim("p1")), "forbidden");
  assert.equal(outcome(base(), ORG, "p1", "cancel_shift", { shiftId: "am" }), "forbidden");
  const held = after(base(), ORG, "m1", "assign", claim("p1"));
  assert.equal(outcome(held, ORG, "p1", "unassign", claim("p1")), "forbidden");
  assert.equal(outcome(base(), ORG, "zz", "claim_shift", claim("zz")), "forbidden");
  assert.equal(outcome(base(), ORG, "m1", "claim_shift", claim("p1")), "ok");
});

test("unknown shifts and people are not found", () => {
  assert.equal(outcome(base(), ORG, "p1", "claim_shift", claim("p1", "ghost")), "not_found");
  assert.equal(outcome(base(), ORG, "m1", "assign", claim("zz")), "not_found");
  assert.equal(outcome(base(), ORG, "m1", "cancel_shift", { shiftId: "ghost" }), "not_found");
  assert.equal(outcome(base(), ORG, "m1", "unassign", claim("p1", "ghost")), "not_found");
});

test("cancelled and started shifts are closed, cancelled first", () => {
  const cancelled = after(base(), ORG, "m1", "cancel_shift", { shiftId: "am" });
  assert.equal(outcome(cancelled, ORG, "p1", "claim_shift", claim("p1")), "shift_cancelled");
  assert.equal(outcome(cancelled, ORG, "m1", "cancel_shift", { shiftId: "am" }), "shift_cancelled");
  const startMs = Date.parse(AM.start);
  assert.equal(outcome(base(), ORG, "p1", "claim_shift", claim("p1"), startMs - 60_000), "ok");
  assert.equal(outcome(base(), ORG, "p1", "claim_shift", claim("p1"), startMs), "shift_started");
  assert.equal(outcome(cancelled, ORG, "p1", "claim_shift", claim("p1"), startMs + 1), "shift_cancelled");
  assert.equal(outcome(base(), ORG, "m1", "cancel_shift", { shiftId: "am" }, startMs), "shift_started");
});

test("already assigned comes before capacity, and capacity before qualification", () => {
  const one = modelWith(ORG, [["m1", "create_shift", { ...AM, capacity: 1 }], ["m1", "assign", claim("p1")]]);
  assert.equal(outcome(one, ORG, "p1", "claim_shift", claim("p1")), "already_assigned");
  assert.equal(outcome(one, ORG, "p2", "claim_shift", claim("p2")), "capacity_full");
  const opener = modelWith(ORG, [["m1", "create_shift", { ...AM, role: "opener", capacity: 1 }],
    ["m1", "assign", claim("p1")]]);
  assert.equal(outcome(opener, ORG, "p2", "claim_shift", claim("p2")), "capacity_full");
  assert.equal(outcome(base(), ORG, "p2", "claim_shift", claim("p2")), "ok");
});

test("a person must be qualified for the role", () => {
  const model = modelWith(ORG, [["m1", "create_shift", { ...AM, role: "opener" }]]);
  assert.equal(outcome(model, ORG, "p2", "claim_shift", claim("p2")), "not_qualified");
  assert.equal(outcome(model, ORG, "p1", "claim_shift", claim("p1")), "ok");
});

test("overlap, minimum rest and weekly hours are separate reasons", () => {
  const model = modelWith(ORG, [
    ["m1", "create_shift", AM],
    ["m1", "create_shift", shiftPayload("mid", "2030-01-07T10:00:00Z", "2030-01-07T16:00:00Z")],
    ["m1", "create_shift", shiftPayload("touch", "2030-01-07T13:00:00Z", "2030-01-07T17:00:00Z")],
    ["m1", "create_shift", shiftPayload("late", "2030-01-07T22:00:00Z", "2030-01-07T23:00:00Z")],
    ["m1", "create_shift", shiftPayload("day2", "2030-01-08T07:00:00Z", "2030-01-08T13:00:00Z")],
    ["m1", "assign", claim("p3")],
  ]);
  assert.equal(outcome(model, ORG, "p3", "claim_shift", claim("p3", "mid")), "overlap");
  assert.equal(outcome(model, ORG, "p3", "claim_shift", claim("p3", "touch")), "min_rest");
  assert.equal(outcome(model, ORG, "p3", "claim_shift", claim("p3", "late")), "min_rest");
  assert.equal(outcome(model, ORG, "p3", "claim_shift", claim("p3", "day2")), "max_hours");
});

test("minimum rest accepts a gap of exactly the limit", () => {
  const model = modelWith(ORG, [["m1", "create_shift", AM],
    ["m1", "create_shift", shiftPayload("exact", "2030-01-07T23:00:00Z", "2030-01-07T23:30:00Z")],
    ["m1", "assign", claim("p1")]]);
  assert.equal(outcome(model, ORG, "p1", "claim_shift", claim("p1", "exact")), "ok");
});

test("weekly minutes are counted per local week starting Monday", () => {
  const tight = { maxWeeklyMinutes: 400 };
  const scenes = [["UTC", "max_hours"], ["America/New_York", "ok"]];
  for (const [timezone, expected] of scenes) {
    const org = makeOrg({ timezone, minRestMinutes: 0,
      people: makeOrg().people.map((person) => (person.id === "p1" ? { ...person, ...tight } : person)) });
    const model = modelWith(org, [
      ["m1", "create_shift", shiftPayload("a", "2030-01-07T00:00:00Z", "2030-01-07T04:00:00Z")],
      ["m1", "create_shift", shiftPayload("b", "2030-01-07T05:00:00Z", "2030-01-07T09:00:00Z")],
      ["m1", "assign", { shiftId: "a", personId: "p1" }]]);
    assert.equal(outcome(model, org, "p1", "claim_shift", { shiftId: "b", personId: "p1" }), expected, timezone);
  }
});

test("unassign removes the person and needs an existing assignment", () => {
  const held = after(base(), ORG, "m1", "assign", claim("p1"));
  assert.deepEqual(toState(after(held, ORG, "m1", "unassign", claim("p1"))).assignments, []);
  assert.equal(outcome(base(), ORG, "m1", "unassign", claim("p1")), "not_assigned");
  assert.equal(outcome(held, ORG, "m1", "unassign", claim("p1"), Date.parse(AM.start)), "shift_started");
});

test("cancelling marks the shift and removes its assignments", () => {
  const held = after(after(base(), ORG, "m1", "assign", claim("p1")), ORG, "m1", "assign", claim("p2"));
  const state = toState(after(held, ORG, "m1", "cancel_shift", { shiftId: "am" }));
  assert.equal(state.shifts.am.cancelled, true);
  assert.deepEqual(state.assignments, []);
});

test("applying an exclusive entry never changes the model it was applied to", () => {
  const before = base();
  const snapshot = JSON.stringify(toState(before));
  after(before, ORG, "p1", "claim_shift", claim("p1"));
  assert.equal(JSON.stringify(toState(before)), snapshot);
});

test("replaying confirmed entries rebuilds the same model without re-checking", () => {
  const live = after(base(), ORG, "m1", "assign", claim("p1"));
  const entries = [entry("m1", "create_shift", AM), entry("m1", "assign", claim("p1"))];
  const replayed = entries.reduce((model, item) => replayEntry(model, ORG, item), emptyModel());
  assert.deepEqual(toState(replayed), toState(live));
});
