import {
  applyExclusive, applyNonExclusive, emptyModel, isExclusive, parseOrganization, replayEntry, toState,
} from "@rota/core";
import { checkBatchOrder, parseBatch } from "./batch.js";
import { DeviceBoundError } from "./errors.js";
import { fingerprintOf } from "./fingerprint.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 500;

function publicResult({ clientSeq, outcome, seq, reason }) {
  return {
    clientSeq,
    outcome,
    ...(seq === undefined ? {} : { seq }),
    ...(reason === undefined ? {} : { reason }),
  };
}

export function createLedger({ org: rawOrg, store, clock }) {
  const org = parseOrganization(rawOrg, "org");
  const cache = { model: emptyModel(), head: 0 };

  async function catchUp(tx) {
    for (let page = await tx.read(cache.head, PAGE); page.length > 0; page = await tx.read(cache.head, PAGE)) {
      for (const entry of page) cache.model = replayEntry(cache.model, org, entry);
      cache.head = page.at(-1).seq;
    }
  }

  async function bindDevice(tx, actorId, clientId) {
    const owner = await tx.clientPerson(clientId);
    if (owner === undefined) await tx.bindClient(clientId, actorId);
    else if (owner !== actorId) throw new DeviceBoundError(clientId);
  }

  function decide(entry) {
    if (isExclusive(entry.type)) {
      return applyExclusive(cache.model, { org, nowMs: clock.now() }, entry);
    }
    if (entry.hlc.wallMs > clock.now() + DAY_MS) return { ok: false, reason: "invalid" };
    return applyNonExclusive(cache.model, org, entry);
  }

  async function process(tx, actorId, clientId, operation) {
    const stored = await tx.outcomeOf(clientId, operation.clientSeq);
    if (stored) return publicResult(stored);
    const entry = { actorId, clientId, clientSeq: operation.clientSeq, hlc: operation.hlc,
      type: operation.type, payload: operation.payload };
    const verdict = decide(entry);
    const base = { clientId, clientSeq: operation.clientSeq, fingerprint: fingerprintOf(operation) };
    if (!verdict.ok) return publicResult(await tx.record({ ...base, outcome: "rejected", reason: verdict.reason }));
    const outcome = isExclusive(operation.type) ? "confirmed" : "accepted";
    const result = await tx.record({ ...base, outcome }, entry);
    cache.model = verdict.model;
    cache.head = result.seq;
    return publicResult(result);
  }

  return Object.freeze({
    submit: (actorId, clientId, rawOps) => {
      const run = store.transaction(async (tx) => {
        const operations = parseBatch(clientId, rawOps);
        await bindDevice(tx, actorId, clientId);
        await catchUp(tx);
        await checkBatchOrder(tx, clientId, operations);
        const results = [];
        for (const operation of operations) results.push(await process(tx, actorId, clientId, operation));
        return results;
      });
      return run.catch((error) => {
        Object.assign(cache, { model: emptyModel(), head: 0 });
        throw error;
      });
    },
    read: (afterSeq, limit) =>
      store.transaction(async (tx) => ({ entries: await tx.read(afterSeq, limit), head: await tx.head() })),
    state: () =>
      store.transaction(async (tx) => {
        await catchUp(tx);
        return toState(cache.model);
      }),
  });
}
