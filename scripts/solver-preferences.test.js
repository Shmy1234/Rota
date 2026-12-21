import assert from "node:assert/strict";
import { test } from "node:test";
import { template, WEEK_DATES } from "../acceptance/support/fixture.js";
import { emptyProblem, fullDay, shiftOf } from "../acceptance/support/problems.js";
import { pythonCommand, runProcess } from "../acceptance/support/processes.js";

test("neutral clears a preference consistently in CP-SAT and fallback", async () => {
  const shift = shiftOf(WEEK_DATES[0], template("close"));
  const problem = emptyProblem({
    people: [{ id: "a", roles: ["barista"], maxWeeklyMinutes: 180 }],
    shifts: [shift],
    availability: [fullDay("a", WEEK_DATES[0])],
    preferences: [{ shiftId: shift.id, personId: "a", preference: "neutral" }],
  });
  for (const flags of [[], ["-S"]]) {
    const solve = preference => runProcess(pythonCommand(), [...flags, "-m", "rota_solver"], {
      input: JSON.stringify({ ...problem, preferences: [{ ...problem.preferences[0], preference }] }),
    });
    const result = await solve("neutral");
    assert.equal(result.code, 0, result.stderr);
    const { assignments, metrics } = JSON.parse(result.stdout);
    assert.deepEqual(assignments, [{ shiftId: shift.id, personId: "a" }]);
    assert.equal(metrics.preferTotal + metrics.avoidTotal, 0);
    const invalid = await solve("other");
    assert.equal(invalid.code, 2);
    assert.equal(invalid.stdout, "");
  }
});
