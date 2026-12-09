import assert from "node:assert/strict";
import { test } from "node:test";
import { applyExclusive, toState } from "../src/index.js";
import { after, entry, makeOrg, modelWith, NOW_MS, outcome, shiftPayload } from "./helpers.js";

const ORG = makeOrg();
const A = shiftPayload("a", "2030-01-08T07:00:00Z", "2030-01-08T13:00:00Z", { capacity: 1 });
const B = shiftPayload("b", "2030-01-09T07:00:00Z", "2030-01-09T13:00:00Z");
const base = () => modelWith(ORG, [["m1", "create_shift", A], ["m1", "create_shift", B]]);
const item = (shiftId, personId) => ({ shiftId, personId });
const publish = (assignments) => ({ assignments });

test("a publish applies every item in one step", () => {
  const model = after(base(), ORG, "m1", "publish_assignments", publish([item("b", "p2"), item("a", "p1")]));
  assert.deepEqual(toState(model).assignments, [item("a", "p1"), item("b", "p2")]);
});

test("only a manager publishes", () => {
  assert.equal(outcome(base(), ORG, "p1", "publish_assignments", publish([item("a", "p1")])), "forbidden");
});

test("items already confirmed are kept and do not fail the publish", () => {
  const held = after(base(), ORG, "m1", "assign", item("a", "p1"));
  const model = after(held, ORG, "m1", "publish_assignments", publish([item("a", "p1"), item("b", "p1")]));
  assert.deepEqual(toState(model).assignments, [item("a", "p1"), item("b", "p1")]);
});

test("one failing item rejects the whole publish and names the first failing item", () => {
  const model = after(base(), ORG, "m1", "assign", item("a", "p2"));
  const items = [item("b", "p1"), item("a", "p1"), item("b", "p3"), item("ghost", "p1")];
  const result = applyExclusive(model, { org: ORG, nowMs: NOW_MS }, entry("m1", "publish_assignments", publish(items)));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "capacity_full");
  assert.equal(result.item, 1);
});

test("items are checked against the items before them", () => {
  const clash = shiftPayload("c", "2030-01-08T10:00:00Z", "2030-01-08T16:00:00Z");
  const model = modelWith(ORG, [["m1", "create_shift", A], ["m1", "create_shift", clash]]);
  const result = applyExclusive(model, { org: ORG, nowMs: NOW_MS },
    entry("m1", "publish_assignments", publish([item("a", "p1"), item("c", "p1")])));
  assert.deepEqual([result.reason, result.item], ["overlap", 1]);
});

test("an empty publish is accepted and changes nothing", () => {
  const model = after(base(), ORG, "m1", "publish_assignments", publish([]));
  assert.deepEqual(toState(model).assignments, []);
});
