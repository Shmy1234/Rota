import assert from "node:assert/strict";
import { test } from "node:test";
import { template, WEEK_DATES } from "../acceptance/support/fixture.js";
import { emptyProblem, fullDay, shiftOf } from "../acceptance/support/problems.js";
import { pythonCommand, runProcess } from "../acceptance/support/processes.js";

const shift = shiftOf(WEEK_DATES[0], template("close"));
const assignment = { shiftId: shift.id, personId: "a" };

function solve(flags, marks) {
  const problem = emptyProblem({
    people: [{ id: "a", roles: ["barista"], maxWeeklyMinutes: 180 }],
    shifts: [shift],
    availability: [fullDay("a", WEEK_DATES[0])],
    preferences: marks.map(preference => ({ ...assignment, preference })),
  });
  return runProcess(pythonCommand(), [...flags, "-m", "rota_solver"], {
    input: JSON.stringify(problem),
  });
}

for (const [mode, flags] of [["CP-SAT", []], ["fallback", ["-S"]]]) {
  test(`${mode} scores only the last valid mark and neutral clears it`, async () => {
    for (const marks of [["neutral"], ["prefer", "neutral"], ["prefer", "avoid"]]) {
      const result = await solve(flags, marks);
      assert.equal(result.code, 0, result.stderr);
      const { assignments, metrics } = JSON.parse(result.stdout);
      assert.deepEqual(assignments, [assignment]);
      assert.equal(metrics.preferTotal, 0);
      assert.equal(metrics.avoidTotal, marks.at(-1) === "avoid" ? 1 : 0);
    }
  });

  for (const marks of [["other"], ["other", "neutral"], ["neutral", "other"],
    [null, "prefer"], ["avoid", []]]) {
    test(`${mode} rejects invalid preferences ${JSON.stringify(marks)}`, async () => {
      const result = await solve(flags, marks);
      assert.equal(result.code, 2);
      assert.equal(result.stdout, "");
      assert.deepEqual(JSON.parse(result.stderr), { error: "invalid_problem" });
    });
  }
}
