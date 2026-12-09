const PAGE_SIZE = 500;

export class NetworkDown extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkDown";
  }
}

export function virtualClock(world, skewMs = 0) {
  return Object.freeze({ now: () => world.nowMs + skewMs });
}

export function faultyTransport(inner, faults) {
  return Object.freeze({
    push: async (clientId, ops) => {
      ensureOnline(faults);
      remember(faults.sent, ops);
      const results = await inner.push(clientId, ops);
      if (shouldLoseResponse(faults)) throw new NetworkDown("response lost");
      return results;
    },
    pull: async (afterSeq, limit) => {
      ensureOnline(faults);
      return inner.pull(afterSeq, limit);
    },
  });
}

function ensureOnline(faults) {
  if (!faults.online) throw new NetworkDown("offline");
}

function remember(sent, ops) {
  for (const op of ops) {
    if (op.clientSeq === sent.length + 1) sent.push(structuredClone(op));
  }
}

function shouldLoseResponse(faults) {
  if (faults.loseNextResponse) {
    faults.loseNextResponse = false;
    return true;
  }
  return faults.lossRate > 0 && faults.rng.chance(faults.lossRate);
}

export async function createDevice(sync, world, options) {
  const store = options.store ?? sync.memoryReplicaStore();
  const clientId = options.clientId ?? `device-${options.personId}`;
  const faults = { online: true, loseNextResponse: false, lossRate: 0, rng: options.rng, sent: [] };
  const replica = await sync.createReplica({
    clientId,
    actorId: options.personId,
    store,
    clock: virtualClock(world, options.skewMs ?? 0),
  });
  const transport = faultyTransport(options.transport, faults);
  const device = { personId: options.personId, clientId, store, faults, replica, submitted: 0 };
  device.submit = async (operation) => {
    const receipt = await replica.submit(operation);
    device.submitted += 1;
    return receipt;
  };
  device.sync = () => replica.sync(transport);
  device.trySync = () => attemptSync(device);
  return device;
}

async function attemptSync(device) {
  try {
    await device.sync();
    return true;
  } catch (error) {
    if (error instanceof NetworkDown) return false;
    throw error;
  }
}

export async function readWholeLog(ledger) {
  const entries = [];
  let page = await ledger.read(0, PAGE_SIZE);
  while (page.entries.length > 0) {
    entries.push(...page.entries);
    page = await ledger.read(entries.at(-1).seq, PAGE_SIZE);
  }
  return entries;
}

export function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}
