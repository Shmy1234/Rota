import assert from "node:assert/strict";
import { test } from "node:test";
import { assertAcknowledgedInLog, assertConverged } from "./support/assertions.js";
import { normalize, readWholeLog } from "./support/devices.js";
import { engineHistory, loadSync } from "./support/engine.js";
import { engineOrg } from "./support/fixture.js";
import { hardConstraintViolations } from "./support/invariants.js";
import { pendingUntil } from "./support/pending.js";
import { baseSeed, createRandom } from "./support/random.js";
import {
  latestRegisterValues,
  registerProjection,
  replayInCausalOrder,
} from "./support/replay.js";

const HISTORIES = 200;
const REPLAYED_HISTORIES = 40;
const AUDITED_HISTORIES = 50;

const pending = (timeout = 120_000) => pendingUntil("Milestone 1", { timeout });

test("replicas converge to the ledger after randomized offline histories", pending(), async () => {
  const sync = await loadSync();
  for (let index = 0; index < HISTORIES; index += 1) {
    const seed = baseSeed() + index;
    const { ledger, devices } = await engineHistory(sync, seed);
    assertConverged(devices, await ledger.state(), `seed ${seed}`);
  }
});

test("the ledger never confirms a state that breaks a hard constraint", pending(), async () => {
  const sync = await loadSync();
  let confirmedAssignments = 0;
  for (let index = 0; index < HISTORIES; index += 1) {
    const seed = baseSeed() + index;
    const { ledger, violations } = await engineHistory(sync, seed);
    const state = await ledger.state();
    assert.deepEqual(violations, [], `seed ${seed}`);
    assert.deepEqual(hardConstraintViolations(engineOrg(), state), [], `seed ${seed}`);
    confirmedAssignments += state.assignments.length;
  }
  assert.ok(confirmedAssignments >= HISTORIES, "too few assignments were confirmed to mean much");
});

test("non-exclusive edits merge identically in every delivery order", pending(), async () => {
  const sync = await loadSync();
  for (let index = 0; index < REPLAYED_HISTORIES; index += 1) {
    const seed = baseSeed() + index;
    await assertOrderIndependent(sync, seed, false, (state) => state);
    await assertOrderIndependent(sync, seed, true, registerProjection);
  }
});

async function assertOrderIndependent(sync, seed, exclusive, project) {
  const history = await engineHistory(sync, seed, exclusive);
  const original = project(normalize(await history.ledger.state()));
  const log = await readWholeLog(history.ledger);
  const rng = createRandom(seed + 7919);
  for (let replay = 0; replay < 4; replay += 1) {
    const ledger = await replayInCausalOrder(sync, history.devices, log, rng);
    const label = `seed ${seed}, exclusive ${exclusive}, replay ${replay}`;
    assert.deepEqual(project(normalize(await ledger.state())), original, label);
    assert.deepEqual(hardConstraintViolations(engineOrg(), await ledger.state()), [], label);
  }
}

test("every acknowledged edit survives unless a later edit overwrote it", pending(), async () => {
  const sync = await loadSync();
  for (let index = 0; index < AUDITED_HISTORIES; index += 1) {
    const seed = baseSeed() + index;
    const { ledger, devices } = await engineHistory(sync, seed);
    const log = await readWholeLog(ledger);
    assertAcknowledgedInLog(devices, log, `seed ${seed}`);
    const registers = registerProjection(normalize(await ledger.state()));
    assert.deepEqual(registers, latestRegisterValues(log), `seed ${seed}`);
  }
});

test("the same seed reproduces the same ledger log", pending(), async () => {
  const sync = await loadSync();
  const seed = baseSeed();
  const first = await engineHistory(sync, seed);
  const second = await engineHistory(sync, seed);
  const other = await engineHistory(sync, seed + 1);
  const firstLog = JSON.stringify(await readWholeLog(first.ledger));
  assert.equal(JSON.stringify(await readWholeLog(second.ledger)), firstLog);
  assert.notEqual(JSON.stringify(await readWholeLog(other.ledger)), firstLog);
  const views = (history) => history.devices.map((d) => JSON.stringify(d.replica.view()));
  assert.deepEqual(views(second), views(first));
});
