import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createLedger, memoryLedgerStore } from "@rota/sync";
import { nextMonday, seedDemo } from "../src/seed.js";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/cafe.json", import.meta.url), "utf8"));
const org = { ...fixture.org, people: fixture.people };
const NOW = Date.UTC(2026, 11, 10, 18, 0);

test("the demo week starts on the next Monday and every seeded assignment is confirmed", async () => {
  assert.equal(new Date(nextMonday(NOW)).toISOString(), "2026-12-14T00:00:00.000Z");
  assert.equal(new Date(nextMonday(Date.UTC(2026, 11, 14, 9))).toISOString(), "2026-12-21T00:00:00.000Z");
  const clock = { now: () => NOW };
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock });
  const seeded = await seedDemo({ ledger, org, clock });
  const state = await ledger.state();
  assert.equal(seeded.shifts, 42);
  assert.equal(state.assignments.length, seeded.confirmed);
  assert.ok(seeded.confirmed >= 30);
  const open = Object.entries(state.shifts).filter(([id, shift]) => {
    const held = state.assignments.filter((item) => item.shiftId === id).length;
    return held < shift.capacity;
  });
  assert.ok(open.length >= 14);
});

test("nextMonday advances strictly to the following Monday for every weekday", () => {
  const expected = "2026-12-21T00:00:00.000Z";
  for (let day = 14; day <= 20; day += 1) {
    assert.equal(new Date(nextMonday(Date.UTC(2026, 11, day, 12, 30))).toISOString(), expected);
  }
});

test("demo seed covers all seven days, leaves open shifts, and respects staff roles and hours", async () => {
  const clock = { now: () => NOW };
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock });
  await seedDemo({ ledger, org, clock });
  const state = await ledger.state();
  const days = new Set(Object.values(state.shifts).map((s) => s.start.slice(0, 10)));
  const roles = new Set(Object.values(state.shifts).map((s) => s.role));
  assert.equal(days.size, 7);
  assert.deepEqual([...roles].sort(), ["barista", "cashier", "opener"]);

  const minutesByPerson = new Map();
  for (const { shiftId, personId } of state.assignments) {
    assert.ok(!shiftId.endsWith("-close") && !shiftId.endsWith("-bar-pm"));
    const shift = state.shifts[shiftId];
    const person = org.people.find((p) => p.id === personId);
    assert.ok(shift && person && person.kind === "staff" && person.roles.includes(shift.role));
    const mins = (Date.parse(shift.end) - Date.parse(shift.start)) / 60_000;
    minutesByPerson.set(personId, (minutesByPerson.get(personId) ?? 0) + mins);
  }
  for (const [personId, total] of minutesByPerson) {
    const person = org.people.find((p) => p.id === personId);
    assert.ok(total <= person.maxWeeklyMinutes);
  }
});

test("the demo has a full feasible schedule with and without OR-Tools", async () => {
  const { scheduleProblem } = await import("../src/generate.js");
  const { spawnSync } = await import("node:child_process");
  const { pythonCommand, ROOT } = await import("../../acceptance/support/processes.js");
  const { solutionViolations } = await import("../../acceptance/support/invariants.js");
  const clock = { now: () => NOW };
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock });
  await seedDemo({ ledger, org, clock });
  const problem = scheduleProblem(org, await ledger.state(), "2026-12-14", 1234, NOW);
  assert.equal(problem.shifts.length, 42);
  for (const flags of [[], ["-S"]]) {
    const result = spawnSync(pythonCommand(), [...flags, "-m", "rota_solver"], {
      cwd: ROOT, input: JSON.stringify(problem), encoding: "utf8", timeout: 30000,
    });
    assert.equal(result.status, 0, result.stderr);
    const proposal = JSON.parse(result.stdout);
    assert.ok(["optimal", "feasible"].includes(proposal.status), proposal.status);
    assert.deepEqual(solutionViolations(problem, proposal), []);
  }
});
