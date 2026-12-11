import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesShiftFilter, nextGridCoord } from "../src/scheduleNav.ts";
import type { Shift } from "../src/types.ts";

const SHIFT: Shift = {
  role: "barista",
  start: "2030-01-08T09:00:00Z",
  end: "2030-01-08T15:00:00Z",
  capacity: 2,
  undesirable: false,
  cancelled: false,
};

test("nextGridCoord moves vertically within a day column and clamps at boundaries", () => {
  const counts = [3, 0, 2, 1];
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 0 }, "ArrowDown"), { day: 0, index: 1 });
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 2 }, "ArrowDown"), undefined);
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 2 }, "ArrowUp"), { day: 0, index: 1 });
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 0 }, "ArrowUp"), undefined);
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 2 }, "Home"), { day: 0, index: 0 });
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 0 }, "End"), { day: 0, index: 2 });
});

test("nextGridCoord skips empty day columns and clamps row index horizontally", () => {
  const counts = [3, 0, 2, 1, 0];
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 2 }, "ArrowRight"), { day: 2, index: 1 });
  assert.deepEqual(nextGridCoord(counts, { day: 2, index: 1 }, "ArrowRight"), { day: 3, index: 0 });
  assert.deepEqual(nextGridCoord(counts, { day: 3, index: 0 }, "ArrowRight"), undefined);
  assert.deepEqual(nextGridCoord(counts, { day: 2, index: 1 }, "ArrowLeft"), { day: 0, index: 1 });
  assert.deepEqual(nextGridCoord(counts, { day: 0, index: 0 }, "ArrowLeft"), undefined);
  assert.equal(nextGridCoord(counts, { day: 0, index: 0 }, "Enter"), undefined);
});

test("matchesShiftFilter applies role and open-only filters accurately", () => {
  assert.equal(matchesShiftFilter(SHIFT, 1, "all", false), true);
  assert.equal(matchesShiftFilter(SHIFT, 1, "barista", true), true);
  assert.equal(matchesShiftFilter(SHIFT, 2, "barista", true), false);
  assert.equal(matchesShiftFilter(SHIFT, 2, "barista", false), true);
  assert.equal(matchesShiftFilter(SHIFT, 0, "cashier", false), false);
  assert.equal(matchesShiftFilter({ ...SHIFT, cancelled: true }, 0, "all", true), false);
  assert.equal(matchesShiftFilter({ ...SHIFT, cancelled: true }, 0, "all", false), true);
});
