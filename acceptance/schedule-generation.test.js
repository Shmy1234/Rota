import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import { createDevice, normalize } from "./support/devices.js";
import {
  engineOrg,
  fullDayWindows,
  MANAGER_ID,
  shiftOperation,
  staffIds,
  template,
  TEMPLATES,
  WEEK_DATES,
} from "./support/fixture.js";
import { hardConstraintViolations, solutionViolations } from "./support/invariants.js";
import { pendingUntil } from "./support/pending.js";
import { emptyProblem, fullDay, plantedProblem, shiftOf } from "./support/problems.js";
import { pythonCommand, runProcess } from "./support/processes.js";
import { baseSeed, createRandom } from "./support/random.js";
import { login, request, withServer } from "./support/server.js";

const SOLVED = ["optimal", "feasible"];
const WEEK_LIMIT_MS = 30_000;
const PUBLISH_DATES = WEEK_DATES.slice(0, 2);

const pending = (timeout = 180_000) => pendingUntil("Milestone 2", { timeout });

async function solve(problem) {
  const input = JSON.stringify(problem);
  const outcome = await runProcess(pythonCommand(), ["-m", "rota_solver"], { input });
  const result = outcome.code === 0 ? JSON.parse(outcome.stdout) : null;
  return { ...outcome, result };
}

async function solveOk(problem) {
  const outcome = await solve(problem);
  assert.equal(outcome.code, 0, outcome.stderr);
  return outcome.result;
}

function baristas(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `b${index + 1}`,
    roles: ["barista"],
    maxWeeklyMinutes: 1200,
  }));
}

function availableEveryDay(people, dates) {
  return people.flatMap((person) => dates.map((date) => fullDay(person.id, date)));
}

test("generated schedules satisfy every hard constraint", pending(), async () => {
  for (let index = 0; index < 5; index += 1) {
    const dates = WEEK_DATES.slice(0, 4);
    const { problem } = plantedProblem(baseSeed() + index, { peopleCount: 12, dates });
    const result = await solveOk(problem);
    assert.ok(SOLVED.includes(result.status), `seed ${baseSeed() + index}: ${result.status}`);
    assert.equal(result.version, 1);
    assert.deepEqual(solutionViolations(problem, result), []);
  }
});

test("fixed assignments are kept", pending(), async () => {
  const people = baristas(2);
  const shift = shiftOf("2030-01-07", template("bar-am"), "s1");
  const lonely = emptyProblem({
    people,
    shifts: [{ ...shift, capacity: 1 }],
    availability: [fullDay("b2", "2030-01-07")],
    fixed: [{ shiftId: "s1", personId: "b1" }],
  });
  const result = await solveOk(lonely);
  assert.ok(SOLVED.includes(result.status));
  assert.deepEqual(result.assignments, [{ shiftId: "s1", personId: "b1" }]);
  const { problem, planted } = plantedProblem(baseSeed(), { peopleCount: 12, dates: WEEK_DATES });
  const withFixed = { ...problem, fixed: planted.slice(0, 3) };
  const planned = await solveOk(withFixed);
  assert.ok(SOLVED.includes(planned.status));
  assert.deepEqual(solutionViolations(withFixed, planned), []);
});

test("impossible coverage is reported as infeasible", pending(), async () => {
  const people = baristas(2);
  const dates = ["2030-01-07"];
  const noOpener = emptyProblem({
    people,
    shifts: [shiftOf("2030-01-07", template("open"))],
    availability: availableEveryDay(people, dates),
  });
  const tooFew = emptyProblem({
    people,
    shifts: [{ ...shiftOf("2030-01-07", template("bar-am")), capacity: 3 }],
    availability: availableEveryDay(people, dates),
  });
  for (const problem of [noOpener, tooFew]) {
    const result = await solveOk(problem);
    assert.deepEqual([result.status, result.assignments], ["infeasible", []]);
  }
});

test("undesirable shifts are spread evenly when possible", pending(), async () => {
  const people = baristas(7);
  const shifts = WEEK_DATES.flatMap((date) => [
    shiftOf(date, template("close")),
    shiftOf(date, template("bar-am")),
  ]);
  const availability = availableEveryDay(people, WEEK_DATES);
  const problem = emptyProblem({ people, shifts, availability });
  const result = await solveOk(problem);
  assert.equal(result.status, "optimal");
  assert.deepEqual(solutionViolations(problem, result), []);
  const closing = new Set(shifts.filter((shift) => shift.undesirable).map((shift) => shift.id));
  const counts = Object.fromEntries(people.map((person) => [person.id, 0]));
  for (const { shiftId, personId } of result.assignments) {
    if (closing.has(shiftId)) counts[personId] += 1;
  }
  assert.deepEqual(Object.values(counts), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(result.metrics.undesirableSpread, 0);
  assert.deepEqual(result.metrics.undesirableCounts, counts);
});

test("preferences are honoured when they cost nothing", pending(), async () => {
  const people = baristas(4);
  const dates = WEEK_DATES.slice(0, 4);
  const shifts = dates.map((date) => ({ ...shiftOf(date, template("bar-am")), capacity: 1 }));
  const preferences = people.flatMap((person, index) => [
    { personId: person.id, shiftId: shifts[index].id, preference: "prefer" },
    { personId: person.id, shiftId: shifts[(index + 1) % 4].id, preference: "avoid" },
  ]);
  const availability = availableEveryDay(people, dates);
  const problem = emptyProblem({ people, shifts, availability, preferences });
  const result = await solveOk(problem);
  assert.equal(result.status, "optimal");
  const expected = people.map((person, index) => ({
    shiftId: shifts[index].id,
    personId: person.id,
  }));
  const sortById = (list) => [...list].sort((a, b) => a.shiftId.localeCompare(b.shiftId));
  assert.deepEqual(sortById(result.assignments), sortById(expected));
  const metrics = result.metrics;
  assert.deepEqual(
    [metrics.preferSatisfied, metrics.preferTotal, metrics.avoidViolated, metrics.avoidTotal],
    [4, 4, 0, 4],
  );
});

test("the same problem and seed give the same result", pending(), async () => {
  const { problem } = plantedProblem(baseSeed(), { peopleCount: 12, dates: WEEK_DATES });
  const first = await solve(problem);
  const second = await solve(problem);
  assert.equal(first.code, 0, first.stderr);
  assert.ok(SOLVED.includes(first.result.status));
  assert.equal(second.stdout, first.stdout);
});

test("invalid problems are refused", pending(), async () => {
  const people = baristas(1);
  const shift = { ...shiftOf("2030-01-07", template("bar-am")), capacity: 1 };
  const availability = [fullDay("b1", "2030-01-07")];
  const valid = emptyProblem({ people, shifts: [shift], availability });
  assert.equal((await solve(valid)).code, 0);
  const withoutShifts = { ...valid };
  delete withoutShifts.shifts;
  const backwards = { ...valid, shifts: [{ ...shift, start: shift.end, end: shift.start }] };
  const noCapacity = { ...valid, shifts: [{ ...shift, capacity: 0 }] };
  for (const problem of [withoutShifts, backwards, noCapacity, "not json"]) {
    const outcome = await solveRaw(problem);
    assert.equal(outcome.code, 2);
    assert.equal(outcome.stdout, "");
    assert.equal(typeof JSON.parse(outcome.stderr).error, "string");
  }
});

function solveRaw(problem) {
  const input = typeof problem === "string" ? problem : JSON.stringify(problem);
  return runProcess(pythonCommand(), ["-m", "rota_solver"], { input });
}

test("a 25-person week solves within 30 seconds", pending(), async () => {
  const options = { peopleCount: 25, dates: WEEK_DATES, timeLimitSeconds: 25 };
  const { problem } = plantedProblem(baseSeed(), options);
  const started = performance.now();
  const result = await solveOk(problem);
  const elapsedMs = performance.now() - started;
  assert.ok(elapsedMs <= WEEK_LIMIT_MS, `took ${Math.round(elapsedMs)} ms`);
  assert.ok(SOLVED.includes(result.status));
  assert.deepEqual(solutionViolations(problem, result), []);
});

async function publishingScene(sync, server) {
  const token = await login(server.url, MANAGER_ID);
  const transport = sync.httpTransport({ baseUrl: server.url, token, fetch: globalThis.fetch });
  const options = { personId: MANAGER_ID, transport, rng: createRandom(baseSeed()) };
  const manager = await createDevice(sync, { nowMs: Date.now() }, options);
  for (const date of PUBLISH_DATES) {
    for (const shiftTemplate of TEMPLATES) {
      await manager.submit(shiftOperation(date, shiftTemplate));
    }
    for (const personId of staffIds()) {
      const payload = { personId, date, windows: fullDayWindows(date) };
      await manager.submit({ type: "set_availability", payload });
    }
  }
  await manager.sync();
  const generated = await request(server.url, "/v1/schedule/generate", {
    token,
    body: { weekStart: WEEK_DATES[0] },
  });
  assert.equal(generated.status, 200);
  assert.ok(SOLVED.includes(generated.body.status));
  return { manager, token, proposal: generated.body };
}

async function canonicalState(server, token) {
  return normalize((await request(server.url, "/v1/state", { token })).body);
}

test("a generated week publishes as one confirmed unit", pending(), async () => {
  const sync = await import("@rota/sync");
  await withServer(async (server) => {
    const { manager, token, proposal } = await publishingScene(sync, server);
    assert.deepEqual((await canonicalState(server, token)).assignments, []);
    const publish = { type: "publish_assignments", payload: { assignments: proposal.assignments } };
    const { clientSeq } = await manager.submit(publish);
    await manager.sync();
    assert.equal(manager.replica.status(clientSeq).status, "confirmed");
    const state = await canonicalState(server, token);
    const label = (a) => `${a.shiftId}/${a.personId}`;
    const byShift = (a, b) => label(a).localeCompare(label(b));
    assert.deepEqual([...state.assignments].sort(byShift), [...proposal.assignments].sort(byShift));
    assert.deepEqual(hardConstraintViolations(engineOrg(), state), []);
    for (const [shiftId, shift] of Object.entries(state.shifts)) {
      const filled = state.assignments.filter((a) => a.shiftId === shiftId).length;
      assert.equal(filled, shift.capacity, shiftId);
    }
  });
});

test("a stale proposal is rejected without partial effect", pending(), async () => {
  const sync = await import("@rota/sync");
  await withServer(async (server) => {
    const { manager, token, proposal } = await publishingScene(sync, server);
    const close = `${PUBLISH_DATES[0]}-close`;
    const holders = proposal.assignments.filter((a) => a.shiftId === close).map((a) => a.personId);
    const claimant = ["p01", "p02", "p03", "p04"].find((personId) => !holders.includes(personId));
    const claim = { shiftId: close, personId: claimant };
    await manager.submit({ type: "assign", payload: claim });
    const publish = { type: "publish_assignments", payload: { assignments: proposal.assignments } };
    const { clientSeq } = await manager.submit(publish);
    await manager.sync();
    const outcome = manager.replica.status(clientSeq);
    assert.equal(outcome.status, "rejected");
    const reasons = ["capacity_full", "already_assigned", "overlap", "min_rest", "max_hours"];
    assert.ok(reasons.includes(outcome.reason), outcome.reason);
    assert.deepEqual((await canonicalState(server, token)).assignments, [claim]);
  });
});
