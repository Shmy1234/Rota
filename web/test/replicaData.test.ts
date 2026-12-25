import assert from "node:assert/strict";
import { test } from "node:test";
import fixture from "../../server/fixtures/cafe.json" with { type: "json" };
import { initialReplica, parseReplica } from "../src/replicaData.ts";

const owner = { personId: "p03", clientId: "web-p03-cafe" };
const org = { ...fixture.org, people: fixture.people.map(({ username, password, ...person }) => person) };
const original = initialReplica(owner, org);

test("a saved replica must belong to the requested account, client and organization", () => {
  const raw = JSON.stringify(original);
  assert.deepEqual(parseReplica(raw, owner, org).org, org);
  assert.throws(() => parseReplica(raw, { ...owner, personId: "p04" }));
  assert.throws(() => parseReplica(raw, { ...owner, clientId: "other" }));
  assert.throws(() => parseReplica(raw, owner, { ...org, minRestMinutes: 0 }));
  const missing = { ...org, people: org.people.filter(({ id }) => id !== owner.personId) };
  assert.throws(() => parseReplica(JSON.stringify({ ...original, org: missing }), owner));
});

const hired = { ...org, people: [...org.people, { ...org.people[1], id: "p99", name: "Noa" }] };

test("a roster change on the same rules is adopted without touching the queue or history", () => {
  const saved = { ...original, ops: [{ ...claim, status: "pending" }] };
  const limits = { ...org, people: org.people.map((person) => ({ ...person, maxWeeklyMinutes: person.maxWeeklyMinutes - 60 })) };
  const left = { ...org, people: org.people.filter(({ id }) => id !== "p04") };
  for (const live of [hired, limits, left]) {
    const { data, org: adopted } = parseReplica(JSON.stringify(saved), owner, live);
    assert.deepEqual(adopted, live);
    assert.deepEqual(data, { ...saved, org: live });
  }
  const { data } = parseReplica(JSON.stringify(saved), owner, hired);
  assert.deepEqual(parseReplica(JSON.stringify(data), owner).org, hired);
});

test("changed scheduling rules or a removed owner are still refused", () => {
  const raw = JSON.stringify(original);
  for (const change of [{ timezone: "Asia/Tokyo" }, { minRestMinutes: org.minRestMinutes + 5 }, { roles: [...org.roles, "chef"] }]) {
    assert.throws(() => parseReplica(raw, owner, { ...hired, ...change }), /Wrong organization/);
  }
  assert.throws(() => parseReplica(raw, owner, { ...org, people: org.people.filter(({ id }) => id !== owner.personId) }), /Unknown member/);
});

test("recovery refuses corrupt records before replay", () => {
  for (const raw of ["null", "{", "[]", "false", ""]) assert.throws(() => parseReplica(raw, owner));
  for (const change of [{ org: null }, { ops: [null] }, { entries: [null], cursor: 1 }, { cursor: -1 }, { hlc: {} }]) {
    assert.throws(() => parseReplica(JSON.stringify({ ...original, ...change }), owner));
  }
});

const claim = { type: "claim_shift", payload: { personId: "p03", shiftId: "last" },
  clientSeq: 1, observedSeq: 0, hlc: original.hlc };
const entry = { ...claim, actorId: owner.personId, clientId: owner.clientId, seq: 1 };

function restore(op: object, entries: object[] = []) {
  return parseReplica(JSON.stringify({ ...original, ops: [{ ...claim, ...op }], entries, cursor: entries.length }), owner);
}

test("queue verdicts need the correct kind, sequence and matching pulled operation", () => {
  for (const change of [
    { status: "confirmed" }, { status: "confirmed", seq: 0 }, { status: "accepted", seq: 2 },
    { status: "rejected", reason: {} }, { status: "rejected", reason: "" },
    { status: "rejected", reason: "invalid", seq: 1 }, { status: "pending", seq: 1 },
    { status: "pending", reason: "invalid" }, { status: "pending", observedSeq: 1 },
  ]) assert.throws(() => restore(change), JSON.stringify(change));
  for (const change of [{ actorId: "p04" }, { clientId: "other" }, { clientSeq: 2 },
    { payload: { ...claim.payload, shiftId: "other" } }, { hlc: { wallMs: 1, counter: 0 } }]) {
    assert.throws(() => restore({ status: "confirmed", seq: 1 }, [{ ...entry, ...change }]));
  }
});

test("push receipts survive the gap before pull and agree with history after pull", () => {
  const preference = { type: "set_preference", payload: { ...claim.payload, preference: "prefer" } };
  for (const receipt of [{ status: "confirmed", seq: 1 }, { ...preference, status: "accepted", seq: 1 }]) {
    restore(receipt);
    restore(receipt, [{ ...entry, ...receipt }]);
  }
  assert.throws(() => restore({ ...preference, status: "accepted", seq: 1 }, [entry]));
  assert.throws(() => restore({ ...preference, status: "confirmed", seq: 1 }));
  assert.throws(() => restore({ status: "rejected", reason: "invalid" }, [entry]));
  restore({ status: "pending" });
  restore({ status: "rejected", reason: "capacity_full" });
});
