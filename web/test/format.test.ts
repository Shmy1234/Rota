import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dateOf,
  dayLabel,
  dayName,
  describeOperation,
  holders,
  hoursLabel,
  instantMs,
  mondayOf,
  nameOf,
  newId,
  REASONS,
  reasonText,
  shiftLabel,
  shiftMinutes,
  timeOf,
  timeRange,
} from "../src/format.ts";
import type { Org, Shift, State } from "../src/types.ts";

const ORG: Org = {
  timezone: "UTC",
  minRestMinutes: 600,
  roles: ["barista", "cashier"],
  people: [
    { id: "m01", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p03", name: "Cal", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p04", name: "Dee", kind: "staff", roles: ["barista", "cashier"], maxWeeklyMinutes: 1200 },
  ],
};

const SHIFT: Shift = {
  role: "barista",
  start: "2030-01-08T09:00:00Z",
  end: "2030-01-08T15:30:00Z",
  capacity: 2,
  undesirable: false,
  cancelled: false,
};

const STATE: State = {
  shifts: { s1: SHIFT },
  assignments: [{ shiftId: "s1", personId: "p03" }],
  availability: {},
  preferences: {},
  swaps: {},
};

test("date and time formatting helpers handle UTC weeks and shifts", () => {
  const tue = instantMs("2030-01-08T09:00:00Z");
  assert.equal(dateOf(tue), "2030-01-08");
  assert.equal(timeOf(SHIFT.start), "09:00");
  assert.equal(dayName(tue), "Tue");
  assert.equal(dayLabel(tue), "Tue 8 Jan");
  assert.equal(dateOf(mondayOf(tue)), "2030-01-07");
  assert.equal(dateOf(mondayOf(instantMs("2030-01-13T23:59:00Z"))), "2030-01-07");
  assert.equal(dateOf(mondayOf(instantMs("2030-01-07T00:00:00Z"))), "2030-01-07");
  assert.equal(shiftMinutes(SHIFT), 390);
  assert.equal(hoursLabel(360), "6 h");
  assert.equal(hoursLabel(390), "6.5 h");
  assert.equal(timeRange(SHIFT), "09:00–15:30");
  assert.equal(shiftLabel(SHIFT), "Tue 8 Jan 09:00–15:30 barista");
});

test("nameOf, holders, and newId resolve org members and shift holders", () => {
  assert.equal(nameOf(ORG, "p03"), "Cal");
  assert.equal(nameOf(ORG, "unknown"), "unknown");
  assert.deepEqual(holders(STATE, "s1"), ["p03"]);
  assert.deepEqual(holders(STATE, "missing"), []);
  const generated = newId("shift");
  assert.ok(generated.startsWith("shift-"));
  assert.ok(generated.length > 6);
});

test("reasonText maps every known rejection reason and falls back safely", () => {
  for (const [code, message] of Object.entries(REASONS)) {
    assert.equal(reasonText(code), message);
    assert.ok(message.length > 5);
  }
  assert.equal(reasonText("custom_reason"), "custom_reason");
});

test("describeOperation formats all operation types cleanly", () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ["claim_shift", { shiftId: "s1", personId: "p03" }, "Claim Tue 8 Jan 09:00–15:30 barista"],
    ["assign", { shiftId: "s1", personId: "p04" }, "Assign Dee to Tue 8 Jan 09:00–15:30 barista"],
    ["unassign", { shiftId: "s1", personId: "p03" }, "Unassign Cal from Tue 8 Jan 09:00–15:30 barista"],
    ["cancel_shift", { shiftId: "s1" }, "Cancel Tue 8 Jan 09:00–15:30 barista"],
    ["create_shift", { role: "cashier", start: "2030-01-09T07:00:00Z" }, "Create cashier shift Wed 9 Jan 07:00"],
    ["set_availability", { date: "2030-01-08" }, "Set availability for Tue 8 Jan"],
    ["set_preference", { shiftId: "s1", preference: "prefer" }, "Mark Tue 8 Jan 09:00–15:30 barista as prefer"],
    ["propose_swap", { shiftId: "s1", toPersonId: "p04" }, "Offer Tue 8 Jan 09:00–15:30 barista to Dee"],
    ["accept_swap", { swapId: "w1" }, "Accept a swap"],
    ["decline_swap", { swapId: "w1" }, "Decline a swap"],
    ["withdraw_swap", { swapId: "w1" }, "Withdraw a swap"],
    ["claim_shift", { shiftId: "missing" }, "Claim a shift"],
    ["unknown_op", {}, "unknown_op"],
  ];
  for (const [type, payload, expected] of cases) {
    assert.equal(describeOperation(type, payload, STATE, ORG), expected);
  }
});
