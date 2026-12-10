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
