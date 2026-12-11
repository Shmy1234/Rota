import assert from "node:assert/strict";
import { test } from "node:test";
import { applyNonExclusive, emptyModel, parseOrganization, toState } from "../src/index.js";

const ORG = parseOrganization({
  timezone: "UTC", minRestMinutes: 600, roles: ["barista", "cashier"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    { id: "p1", name: "Alex", kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 },
    { id: "p2", name: "Bea", kind: "staff", roles: ["barista", "cashier"], maxWeeklyMinutes: 1200 },
  ],
}, "org");
const NEW_YORK = parseOrganization({ ...ORG, timezone: "America/New_York" }, "org");
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-07T07:00:00Z",
  end: "2030-01-07T13:00:00Z", capacity: 2, undesirable: false };

let counter = 0;
function entry(actorId, type, payload, stamp = {}) {
  counter += 1;
  return { actorId, clientId: stamp.clientId ?? `c-${actorId}`, clientSeq: stamp.clientSeq ?? counter,
    hlc: { wallMs: stamp.wallMs ?? counter, counter: stamp.counter ?? 0 }, type, payload };
}

function applyAll(entries, org = ORG, model = emptyModel()) {
  return entries.reduce((current, next) => {
    const result = applyNonExclusive(current, org, next);
    return result.ok ? result.model : current;
  }, model);
}

function rejection(model, org, candidate) {
  const result = applyNonExclusive(model, org, candidate);
  assert.equal(result.ok, false);
  return result.reason;
}

const withShift = () => applyAll([entry("m1", "create_shift", SHIFT)]);

test("a manager creates a shift that is stored uncancelled", () => {
  assert.deepEqual(toState(withShift()).shifts.s1, {
    role: "barista", start: SHIFT.start, end: SHIFT.end, capacity: 2, undesirable: false, cancelled: false,
  });
});

test("the empty state has the five parts of the state shape", () => {
  assert.deepEqual(toState(emptyModel()),
    { shifts: {}, assignments: [], availability: {}, preferences: {}, swaps: {} });
});

test("creating a shift needs a manager, a known role and one local date", () => {
  assert.equal(rejection(emptyModel(), ORG, entry("p1", "create_shift", SHIFT)), "forbidden");
  assert.equal(rejection(emptyModel(), ORG, entry("zz", "create_shift", SHIFT)), "forbidden");
  assert.equal(rejection(emptyModel(), ORG, entry("m1", "create_shift", { ...SHIFT, role: "chef" })), "invalid");
  const overMidnight = { ...SHIFT, start: "2030-01-07T04:00:00Z", end: "2030-01-07T06:00:00Z" };
  assert.equal(applyNonExclusive(emptyModel(), ORG, entry("m1", "create_shift", overMidnight)).ok, true);
  assert.equal(rejection(emptyModel(), NEW_YORK, entry("m1", "create_shift", overMidnight)), "invalid");
});

test("reusing a shift id is a duplicate", () => {
  assert.equal(rejection(withShift(), ORG, entry("m1", "create_shift", SHIFT)), "duplicate");
});

const DAY = "2030-01-07";
const win = (from, to) => ({ start: `${DAY}T${from}:00Z`, end: `${DAY}T${to}:00Z` });

test("availability replaces the whole day and an empty day stays recorded", () => {
  const model = applyAll([
    entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("06:00", "10:00")] }),
    entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("12:00", "20:00")] }),
    entry("p2", "set_availability", { personId: "p2", date: DAY, windows: [] }),
  ]);
  assert.deepEqual(toState(model).availability,
    { p1: { [DAY]: [win("12:00", "20:00")] }, p2: { [DAY]: [] } });
});

test("availability is set by the person or a manager, for a known person, inside the date", () => {
  const own = { personId: "p1", date: DAY, windows: [win("06:00", "10:00")] };
  assert.equal(rejection(emptyModel(), ORG, entry("p2", "set_availability", own)), "forbidden");
  assert.equal(applyNonExclusive(emptyModel(), ORG, entry("m1", "set_availability", own)).ok, true);
  assert.equal(rejection(emptyModel(), ORG, entry("m1", "set_availability", { ...own, personId: "zz" })), "not_found");
  const nextDay = { ...own, windows: [{ start: "2030-01-08T01:00:00Z", end: "2030-01-08T02:00:00Z" }] };
  assert.equal(rejection(emptyModel(), ORG, entry("p1", "set_availability", nextDay)), "invalid");
  const toMidnight = { ...own, windows: [{ start: "2030-01-07T20:00:00Z", end: "2030-01-08T00:00:00Z" }] };
  assert.equal(applyNonExclusive(emptyModel(), ORG, entry("p1", "set_availability", toMidnight)).ok, true);
});

test("the greater timestamp wins whatever order the writes arrive in", () => {
  const early = entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("06:00", "10:00")] },
    { wallMs: 10, clientId: "a", clientSeq: 1 });
  const late = entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("12:00", "20:00")] },
    { wallMs: 20, clientId: "b", clientSeq: 1 });
  assert.deepEqual(toState(applyAll([early, late])), toState(applyAll([late, early])));
  assert.deepEqual(toState(applyAll([late, early])).availability.p1[DAY], [win("12:00", "20:00")]);
});

test("a stale write after a neutral preference does not bring the mark back", () => {
  const prefer = entry("p1", "set_preference", { personId: "p1", shiftId: "s1", preference: "prefer" },
    { wallMs: 10 });
  const neutral = entry("p1", "set_preference", { personId: "p1", shiftId: "s1", preference: "neutral" },
    { wallMs: 20 });
  assert.deepEqual(toState(applyAll([prefer], ORG, withShift())).preferences, { p1: { s1: "prefer" } });
  assert.deepEqual(toState(applyAll([prefer, neutral], ORG, withShift())).preferences, {});
  assert.deepEqual(toState(applyAll([neutral, prefer], ORG, withShift())).preferences, {});
});

test("preferences need a known shift and person and the right actor", () => {
  const mark = { personId: "p1", shiftId: "s1", preference: "avoid" };
  assert.equal(rejection(withShift(), ORG, entry("p2", "set_preference", mark)), "forbidden");
  assert.equal(rejection(withShift(), ORG, entry("p1", "set_preference", { ...mark, shiftId: "nope" })), "not_found");
  assert.equal(rejection(withShift(), ORG, entry("m1", "set_preference", { ...mark, personId: "zz" })), "not_found");
  assert.equal(applyNonExclusive(withShift(), ORG, entry("m1", "set_preference", mark)).ok, true);
});

test("a swap proposal is stored open with the actor as proposer", () => {
  const proposal = { swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: null };
  const model = applyAll([entry("p1", "propose_swap", proposal)], ORG, withShift());
  assert.deepEqual(toState(model).swaps.w1,
    { fromPersonId: "p1", shiftId: "s1", toPersonId: "p2", counterShiftId: null, status: "open" });
});

test("swap proposals name known shifts and another person, with a fresh id", () => {
  const proposal = { swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: null };
  const base = withShift();
  assert.equal(rejection(base, ORG, entry("p1", "propose_swap", { ...proposal, toPersonId: "p1" })), "invalid");
  assert.equal(rejection(base, ORG, entry("p1", "propose_swap", { ...proposal, toPersonId: "zz" })), "not_found");
  assert.equal(rejection(base, ORG, entry("p1", "propose_swap", { ...proposal, shiftId: "no" })), "not_found");
  assert.equal(rejection(base, ORG, entry("p1", "propose_swap", { ...proposal, counterShiftId: "no" })), "not_found");
  const taken = applyAll([entry("p1", "propose_swap", proposal)], ORG, base);
  assert.equal(rejection(taken, ORG, entry("m1", "propose_swap", proposal)), "duplicate");
});

function shuffle(items, seed) {
  let state = seed;
  const next = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  return items.map((item) => [next(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
}

test("registers merge identically in every delivery order", () => {
  const writes = [];
  for (let index = 0; index < 24; index += 1) {
    const clientId = `c${index % 3}`;
    const windows = index % 4 === 0 ? [] : [win("06:00", `${7 + (index % 10)}:00`.padStart(5, "0"))];
    writes.push(entry("m1", "set_availability", { personId: `p${1 + (index % 2)}`, date: DAY, windows },
      { wallMs: 100 + (index % 5), counter: index % 2, clientId, clientSeq: index + 1 }));
    writes.push(entry("m1", "set_preference", { personId: "p1", shiftId: "s1",
      preference: ["prefer", "avoid", "neutral"][index % 3] },
    { wallMs: 100 + (index % 7), clientId, clientSeq: 100 + index }));
  }
  const reference = toState(applyAll(writes, ORG, withShift()));
  for (let seed = 1; seed <= 20; seed += 1) {
    assert.deepEqual(toState(applyAll(shuffle(writes, seed), ORG, withShift())), reference);
  }
});

test("applying an entry never changes the model it was applied to", () => {
  const before = withShift();
  const snapshot = JSON.stringify(toState(before));
  applyNonExclusive(before, ORG, entry("p1", "set_preference", { personId: "p1", shiftId: "s1", preference: "prefer" }));
  assert.equal(JSON.stringify(toState(before)), snapshot);
  assert.ok(Object.isFrozen(before));
});

test("availability accepts four adjacent windows and respects local timezone day boundaries", () => {
  const four = [win("06:00", "10:00"), win("10:00", "14:00"), win("14:00", "18:00"), win("18:00", "22:00")];
  const applied = applyNonExclusive(emptyModel(), ORG, entry("p1", "set_availability", { personId: "p1", date: DAY, windows: four }));
  assert.equal(applied.ok, true);
  assert.deepEqual(toState(applied.model).availability.p1[DAY], four);

  const nyDay = "2030-01-07";
  const nyEvening = [{ start: "2030-01-07T23:00:00Z", end: "2030-01-08T05:00:00Z" }];
  assert.equal(
    applyNonExclusive(emptyModel(), NEW_YORK, entry("p1", "set_availability", { personId: "p1", date: nyDay, windows: nyEvening })).ok,
    true,
  );
  const nyPastMidnight = [{ start: "2030-01-07T23:00:00Z", end: "2030-01-08T05:01:00Z" }];
  assert.equal(
    rejection(emptyModel(), NEW_YORK, entry("p1", "set_availability", { personId: "p1", date: nyDay, windows: nyPastMidnight })),
    "invalid",
  );
});

test("concurrent availability edits at identical wallMs break ties by counter, clientId, and clientSeq", () => {
  const a = entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("06:00", "09:00")] },
    { wallMs: 500, counter: 0, clientId: "d-a", clientSeq: 1 });
  const b = entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("09:00", "12:00")] },
    { wallMs: 500, counter: 0, clientId: "d-b", clientSeq: 1 });
  const c = entry("p1", "set_availability", { personId: "p1", date: DAY, windows: [win("12:00", "15:00")] },
    { wallMs: 500, counter: 1, clientId: "d-a", clientSeq: 2 });
  assert.deepEqual(toState(applyAll([a, b])).availability.p1[DAY], [win("09:00", "12:00")]);
  assert.deepEqual(toState(applyAll([b, a])).availability.p1[DAY], [win("09:00", "12:00")]);
  assert.deepEqual(toState(applyAll([c, b, a])).availability.p1[DAY], [win("12:00", "15:00")]);
});
