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

test("recovery refuses corrupt records before replay", () => {
  for (const raw of ["null", "{", "[]", "false", ""]) assert.throws(() => parseReplica(raw, owner));
  for (const change of [{ org: null }, { ops: [null] }, { entries: [null], cursor: 1 }, { cursor: -1 }, { hlc: {} }]) {
    assert.throws(() => parseReplica(JSON.stringify({ ...original, ...change }), owner));
  }
});
