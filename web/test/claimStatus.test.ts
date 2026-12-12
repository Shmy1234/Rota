import assert from "node:assert/strict";
import { test } from "node:test";
import { claimStatus } from "../src/claimStatus.ts";

const me = { id: "a", roles: ["barista"], kind: "staff", maxWeeklyMinutes: 90 };
const org = { people: [me], timezone: "UTC", minRestMinutes: 60 };
const shift = { start: "2030-01-01T09:00:00Z", end: "2030-01-01T10:00:00Z", capacity: 1, role: "barista" };
const state = { shifts: { s: shift }, assignments: [], availability: {} };

test("availability is advisory for an otherwise valid claim", () => {
  assert.equal(claimStatus(state, org, me, "s", [], 0), "unmarked");
  const availability = { a: { "2030-01-01": [shift] } };
  assert.equal(claimStatus({ ...state, availability }, org, me, "s", [], 0), "available");
});

test("pending, started and conflicting claims have no action", () => {
  const payload = { shiftId: "s", personId: "a" };
  assert.equal(claimStatus(state, org, me, "s", [{ type: "claim_shift", payload }], 0), "blocked");
  assert.equal(claimStatus(state, org, me, "s", [], Date.parse(shift.start)), "blocked");
  const busy = { ...state, shifts: { s: shift, other: shift }, assignments: [{ ...payload, shiftId: "other" }] };
  assert.equal(claimStatus(busy, org, me, "s", [], 0), "blocked");
});
