import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultAvailabilityPerson,
  spansEqual,
  spansFromWindows,
  toPayloadWindows,
  validateSpans,
} from "../src/availabilityLogic.ts";
import type { Org } from "../src/types.ts";

const ORG: Org = {
  timezone: "UTC",
  minRestMinutes: 600,
  roles: ["barista"],
  people: [
    { id: "m01", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p01", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p02", name: "Bea", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
  ],
};

test("defaultAvailabilityPerson picks first staff member for managers and self for staff", () => {
  assert.equal(defaultAvailabilityPerson(ORG, ORG.people[0]), "p01");
  assert.equal(defaultAvailabilityPerson(ORG, ORG.people[2]), "p02");
  const managersOnly: Org = { ...ORG, people: [ORG.people[0]] };
  assert.equal(defaultAvailabilityPerson(managersOnly, ORG.people[0]), "m01");
});

test("spansFromWindows and toPayloadWindows round-trip availability windows", () => {
  const windows = [
    { start: "2030-01-08T08:00:00Z", end: "2030-01-08T12:00:00Z" },
    { start: "2030-01-08T14:00:00Z", end: "2030-01-08T18:00:00Z" },
  ];
  const spans = spansFromWindows(windows);
  assert.deepEqual(spans, [
    { from: "08:00", to: "12:00" },
    { from: "14:00", to: "18:00" },
  ]);
  assert.deepEqual(toPayloadWindows("2030-01-08", spans), windows);
  assert.deepEqual(spansFromWindows(undefined), []);
});

test("validateSpans enforces order, non-overlap, valid bounds, and four-window cap", () => {
  assert.equal(validateSpans([]), undefined);
  assert.equal(
    validateSpans([
      { from: "06:00", to: "10:00" },
      { from: "10:00", to: "14:00" },
      { from: "14:00", to: "18:00" },
      { from: "18:00", to: "22:00" },
    ]),
    undefined,
  );
  assert.ok(validateSpans([{ from: "12:00", to: "12:00" }]));
  assert.ok(validateSpans([{ from: "15:00", to: "12:00" }]));
  assert.ok(validateSpans([{ from: "08:00", to: "13:00" }, { from: "12:00", to: "16:00" }]));
  assert.ok(validateSpans([{ from: "14:00", to: "18:00" }, { from: "08:00", to: "12:00" }]));
  assert.ok(
    validateSpans([
      { from: "06:00", to: "08:00" },
      { from: "08:00", to: "10:00" },
      { from: "10:00", to: "12:00" },
      { from: "12:00", to: "14:00" },
      { from: "14:00", to: "16:00" },
    ]),
  );
});

test("spansEqual detects dirty edits accurately", () => {
  assert.equal(spansEqual([], []), true);
  assert.equal(spansEqual([{ from: "08:00", to: "12:00" }], [{ from: "08:00", to: "12:00" }]), true);
  assert.equal(spansEqual([{ from: "08:00", to: "12:00" }], [{ from: "08:00", to: "13:00" }]), false);
  assert.equal(spansEqual([{ from: "08:00", to: "12:00" }], []), false);
});
