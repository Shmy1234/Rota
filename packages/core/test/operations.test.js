import assert from "node:assert/strict";
import { test } from "node:test";
import { isExclusive, parseOperation, OPERATION_TYPES, ParseError } from "../src/index.js";

const SHIFT = {
  shiftId: "s1", role: "barista", start: "2030-01-07T07:00:00Z", end: "2030-01-07T13:00:00Z",
  capacity: 2, undesirable: false,
};
const VALID = {
  create_shift: SHIFT,
  cancel_shift: { shiftId: "s1" },
  set_availability: { personId: "p1", date: "2030-01-07",
    windows: [{ start: "2030-01-07T06:00:00Z", end: "2030-01-07T10:00:00Z" },
      { start: "2030-01-07T12:00:00Z", end: "2030-01-07T20:00:00Z" }] },
  set_preference: { personId: "p1", shiftId: "s1", preference: "prefer" },
  claim_shift: { shiftId: "s1", personId: "p1" },
  assign: { shiftId: "s1", personId: "p1" },
  unassign: { shiftId: "s1", personId: "p1" },
  propose_swap: { swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: null },
  accept_swap: { swapId: "w1" },
  decline_swap: { swapId: "w1" },
  withdraw_swap: { swapId: "w1" },
  publish_assignments: { assignments: [{ shiftId: "s1", personId: "p1" }] },
};

function refuses(type, payload) {
  assert.throws(() => parseOperation({ type, payload }, "op"), ParseError, JSON.stringify(payload));
}

test("every operation type has a valid example and is covered here", () => {
  assert.deepEqual(Object.keys(VALID).sort(), [...OPERATION_TYPES].sort());
  assert.equal(OPERATION_TYPES.length, 12);
});

test("valid operations parse into frozen values equal to the input", () => {
  for (const [type, payload] of Object.entries(VALID)) {
    const op = parseOperation({ type, payload }, "op");
    assert.deepEqual(op, { type, payload });
    assert.ok(Object.isFrozen(op) && Object.isFrozen(op.payload), type);
  }
});

test("exclusive operations are the eight of FR-5", () => {
  const exclusive = OPERATION_TYPES.filter(isExclusive).sort();
  assert.deepEqual(exclusive, ["accept_swap", "assign", "cancel_shift", "claim_shift",
    "decline_swap", "publish_assignments", "unassign", "withdraw_swap"]);
});

test("unknown types, missing payloads and extra fields are refused", () => {
  assert.throws(() => parseOperation({ type: "delete_everything", payload: {} }, "op"), ParseError);
  assert.throws(() => parseOperation({ type: "assign" }, "op"), ParseError);
  assert.throws(() => parseOperation(null, "op"), ParseError);
  assert.throws(() => parseOperation({ type: "assign", payload: VALID.assign, extra: 1 }, "op"), ParseError);
  refuses("assign", { ...VALID.assign, extra: 1 });
  refuses("assign", { shiftId: "s1" });
});

test("shift payloads enforce times, duration and capacity", () => {
  refuses("create_shift", { ...SHIFT, end: SHIFT.start });
  refuses("create_shift", { ...SHIFT, end: "2030-01-07T06:00:00Z" });
  refuses("create_shift", { ...SHIFT, end: "2030-01-07T07:29:00Z" });
  refuses("create_shift", { ...SHIFT, end: "2030-01-07T19:01:00Z" });
  refuses("create_shift", { ...SHIFT, capacity: 0 });
  refuses("create_shift", { ...SHIFT, capacity: 11 });
  refuses("create_shift", { ...SHIFT, capacity: 1.5 });
  refuses("create_shift", { ...SHIFT, undesirable: "yes" });
  refuses("create_shift", { ...SHIFT, start: "2030-01-07T07:00:30Z" });
  assert.equal(parseOperation({ type: "create_shift", payload: { ...SHIFT, end: "2030-01-07T07:30:00Z" } }, "op")
    .payload.end, "2030-01-07T07:30:00Z");
  assert.equal(parseOperation({ type: "create_shift", payload: { ...SHIFT, end: "2030-01-07T19:00:00Z" } }, "op")
    .payload.end, "2030-01-07T19:00:00Z");
});

test("availability windows are at most four, sorted and non-overlapping", () => {
  const w = (from, to) => ({ start: `2030-01-07T${from}:00Z`, end: `2030-01-07T${to}:00Z` });
  const base = VALID.set_availability;
  refuses("set_availability", { ...base, windows: [w("06:00", "06:00")] });
  refuses("set_availability", { ...base, windows: [w("08:00", "10:00"), w("06:00", "07:00")] });
  refuses("set_availability", { ...base, windows: [w("06:00", "09:00"), w("08:00", "10:00")] });
  refuses("set_availability", { ...base, windows: [w("01:00", "02:00"), w("03:00", "04:00"),
    w("05:00", "06:00"), w("07:00", "08:00"), w("09:00", "10:00")] });
  refuses("set_availability", { ...base, date: "2030-02-30" });
  const touching = { ...base, windows: [w("06:00", "08:00"), w("08:00", "10:00")] };
  assert.equal(parseOperation({ type: "set_availability", payload: touching }, "op").payload.windows.length, 2);
  assert.deepEqual(parseOperation({ type: "set_availability", payload: { ...base, windows: [] } }, "op")
    .payload.windows, []);
});

test("preferences, swaps and publishes validate their fields", () => {
  refuses("set_preference", { ...VALID.set_preference, preference: "love" });
  refuses("propose_swap", { ...VALID.propose_swap, counterShiftId: undefined });
  refuses("propose_swap", { ...VALID.propose_swap, counterShiftId: "" });
  refuses("propose_swap", { ...VALID.propose_swap, toPersonId: "bad id" });
  refuses("publish_assignments", { assignments: "all" });
  refuses("publish_assignments", { assignments: [{ shiftId: "s1" }] });
  refuses("publish_assignments", { assignments: [VALID.assign, VALID.assign] });
  assert.deepEqual(parseOperation({ type: "publish_assignments", payload: { assignments: [] } }, "op")
    .payload.assignments, []);
});

test("parsing does not modify its input", () => {
  const raw = { type: "set_availability", payload: structuredClone(VALID.set_availability) };
  const before = structuredClone(raw);
  parseOperation(raw, "op");
  assert.deepEqual(raw, before);
});
