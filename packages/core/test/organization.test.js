import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrganization, ParseError } from "../src/index.js";

function validOrg() {
  return {
    timezone: "Europe/London",
    minRestMinutes: 600,
    roles: ["barista", "cashier"],
    people: [
      { id: "m01", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
      { id: "p01", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200,
        username: "alex", password: "secret" },
    ],
  };
}

test("a valid organization is parsed into a frozen value without credentials", () => {
  const org = parseOrganization(validOrg(), "org");
  assert.equal(org.people.length, 2);
  assert.equal(Object.hasOwn(org.people[1], "password"), false);
  assert.equal(Object.hasOwn(org.people[1], "username"), false);
  assert.ok(Object.isFrozen(org) && Object.isFrozen(org.people) && Object.isFrozen(org.people[0]));
  assert.ok(Object.isFrozen(org.people[1].roles));
});

test("parsing does not modify its input", () => {
  const raw = validOrg();
  parseOrganization(raw, "org");
  assert.deepEqual(raw, validOrg());
});

test("invalid organizations are refused", () => {
  const cases = {
    "unknown time zone": (org) => { org.timezone = "Mars/Base"; },
    "negative rest": (org) => { org.minRestMinutes = -1; },
    "no roles": (org) => { org.roles = []; },
    "duplicate role": (org) => { org.roles = ["barista", "barista"]; },
    "duplicate person": (org) => { org.people[1].id = "m01"; },
    "bad kind": (org) => { org.people[1].kind = "boss"; },
    "role outside the list": (org) => { org.people[1].roles = ["chef"]; },
    "zero weekly limit": (org) => { org.people[1].maxWeeklyMinutes = 0; },
    "empty name": (org) => { org.people[1].name = ""; },
  };
  for (const [label, damage] of Object.entries(cases)) {
    const org = validOrg();
    damage(org);
    assert.throws(() => parseOrganization(org, "org"), ParseError, label);
  }
});
