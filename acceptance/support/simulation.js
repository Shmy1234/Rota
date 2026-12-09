import { createDevice } from "./devices.js";
import { engineOrg, MANAGER_ID, staffIds, weekShiftOperations } from "./fixture.js";
import { hardConstraintViolations } from "./invariants.js";
import { managerOperation, staffOperation } from "./operations.js";
import { createRandom } from "./random.js";

const MINUTE_MS = 60_000;
const MAX_SKEW_MS = 120 * MINUTE_MS;
const LOSS_RATE = 0.2;

export async function runHistory(options) {
  const rng = createRandom(options.seed);
  const world = { nowMs: options.startMs };
  const { ledger, makeTransport } = options.connect(world);
  const env = { ...options, rng, world, ledger, makeTransport, violations: [], idCounter: 0 };
  env.exclusive = options.exclusive !== false;
  const devices = await createDevices(env);
  await setUp(env, devices);
  for (let step = 0; step < options.steps; step += 1) await randomStep(env, devices, step);
  await quiesce(env, devices);
  return { ledger, devices, violations: env.violations };
}

async function createDevices(env) {
  const staff = env.rng.shuffle(staffIds()).slice(0, env.rng.int(3, 5));
  const devices = [];
  for (const [index, personId] of [MANAGER_ID, ...staff].entries()) {
    const skewMs = index === 0 ? 0 : env.rng.int(-MAX_SKEW_MS, MAX_SKEW_MS);
    const transport = env.makeTransport(personId);
    const clientId = `c${env.seed}-${index}`;
    const options = { personId, clientId, transport, skewMs, rng: env.rng };
    devices.push(await createDevice(env.sync, env.world, options));
  }
  return devices;
}

async function setUp(env, devices) {
  const [manager] = devices;
  for (const operation of weekShiftOperations()) await manager.submit(operation);
  for (const device of devices) await device.sync();
  for (const device of devices) device.faults.lossRate = LOSS_RATE;
}

async function randomStep(env, devices, step) {
  env.world.nowMs += env.rng.int(1, 5) * MINUTE_MS;
  const device = env.rng.pick(devices);
  const roll = env.rng.next();
  if (roll < 0.15) device.faults.online = !device.faults.online;
  else if (roll < 0.45) await syncAndCheck(env, device, step);
  else await device.submit(nextOperation(env, device));
}

function nextOperation(env, device) {
  const context = {
    rng: env.rng,
    view: device.replica.view(),
    personId: device.personId,
    isManager: device.personId === MANAGER_ID,
    exclusive: env.exclusive,
    newId: (prefix) => {
      env.idCounter += 1;
      return `${prefix}${env.seed}-${env.idCounter}`;
    },
  };
  return context.isManager ? managerOperation(context) : staffOperation(context);
}

async function syncAndCheck(env, device, step) {
  await device.trySync();
  await checkLedger(env, step);
}

async function checkLedger(env, step) {
  const problems = hardConstraintViolations(engineOrg(), await env.ledger.state());
  if (problems.length > 0) env.violations.push({ seed: env.seed, step, problems });
}

async function quiesce(env, devices) {
  for (const device of devices) Object.assign(device.faults, { online: true, lossRate: 0 });
  for (const round of ["first", "second"]) {
    for (const device of devices) {
      await device.sync();
      await checkLedger(env, `quiescence ${round} round`);
    }
  }
}
