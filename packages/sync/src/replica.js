import {
  emptyModel, parseId, parseOperation, parseOrganization, receiveHlc, replayEntry, tickHlc, ZERO_HLC,
} from "@rota/core";
import { buildView, statusOf } from "./replicaView.js";

const BATCH = 500;

function freshData(clientId, actorId) {
  return { clientId, actorId, org: undefined, hlc: ZERO_HLC, ops: [], entries: [], cursor: 0 };
}

function wireOf({ clientSeq, hlc, observedSeq, type, payload }) {
  return { clientSeq, hlc, observedSeq, type, payload };
}

function serialize() {
  let queue = Promise.resolve();
  return (work) => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
}

export async function createReplica({ clientId, actorId, store, clock, org }) {
  parseId(clientId, "clientId");
  parseId(actorId, "actorId");
  const data = (await store.load()) ?? freshData(clientId, actorId);
  if (org !== undefined && data.org === undefined) data.org = org;
  const state = { org: data.org && parseOrganization(data.org, "org"), confirmed: emptyModel() };
  for (const entry of data.entries) state.confirmed = replayEntry(state.confirmed, state.org, entry);
  const save = () => store.save(data);
  const exclusive = serialize();

  function absorb(entries) {
    for (const entry of entries) {
      state.confirmed = replayEntry(state.confirmed, state.org, entry);
      data.entries.push(entry);
      data.cursor = entry.seq;
      data.hlc = receiveHlc(data.hlc, entry.hlc, clock.now());
    }
  }

  function record(results) {
    for (const result of results) {
      const operation = data.ops[result.clientSeq - 1];
      operation.status = result.outcome;
      if (result.seq !== undefined) operation.seq = result.seq;
      if (result.reason !== undefined) operation.reason = result.reason;
    }
  }

  async function push(transport) {
    let pushed = 0;
    for (let waiting = unsent(); waiting.length > 0; waiting = unsent()) {
      const batch = waiting.slice(0, BATCH);
      record(await transport.push(data.clientId, batch.map(wireOf)));
      pushed += batch.length;
      await save();
    }
    return pushed;
  }

  async function pull(transport) {
    let pulled = 0;
    for (;;) {
      const { entries, head } = await transport.pull(data.cursor, BATCH);
      absorb(entries);
      pulled += entries.length;
      await save();
      if (entries.length === 0 || data.cursor >= head) return pulled;
    }
  }

  const unsent = () => data.ops.filter((operation) => operation.status === "pending");

  return Object.freeze({
    clientId: data.clientId,
    actorId: data.actorId,
    submit: (raw) =>
      exclusive(async () => {
        const { type, payload } = parseOperation(raw, "operation");
        data.hlc = tickHlc(data.hlc, clock.now());
        const clientSeq = data.ops.length + 1;
        data.ops.push({ clientSeq, hlc: data.hlc, observedSeq: data.cursor, type, payload, status: "pending" });
        await save();
        return { clientSeq };
      }),
    view: () => buildView(data, state.org, state.confirmed),
    status: (clientSeq) => statusOf(data, clientSeq),
    cursor: () => data.cursor,
    sync: (transport) =>
      exclusive(async () => {
        const pushed = await push(transport);
        const pulled = await pull(transport);
        return { pushed, pulled };
      }),
  });
}
