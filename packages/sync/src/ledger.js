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

  function catchUp(tx) {
    for (let page = tx.read(cache.head, PAGE); page.length > 0; page = tx.read(cache.head, PAGE)) {
      for (const entry of page) cache.model = replayEntry(cache.model, org, entry);
      cache.head = page.at(-1).seq;
    }
  }

  function bindDevice(tx, actorId, clientId) {
    const owner = tx.clientPerson(clientId);
    if (owner === undefined) tx.bindClient(clientId, actorId);
    else if (owner !== actorId) throw new DeviceBoundError(clientId);
  }

  function decide(entry) {
    if (isExclusive(entry.type)) {
      return applyExclusive(cache.model, { org, nowMs: clock.now() }, entry);
    }
    if (entry.hlc.wallMs > clock.now() + DAY_MS) return { ok: false, reason: "invalid" };
    return applyNonExclusive(cache.model, org, entry);
  }

  function process(tx, actorId, clientId, operation) {
    const stored = tx.outcomeOf(clientId, operation.clientSeq);
    if (stored) return publicResult(stored);
    const entry = { actorId, clientId, clientSeq: operation.clientSeq, hlc: operation.hlc,
      type: operation.type, payload: operation.payload };
    const verdict = decide(entry);
    const base = { clientId, clientSeq: operation.clientSeq, fingerprint: fingerprintOf(operation) };
    if (!verdict.ok) return publicResult(tx.record({ ...base, outcome: "rejected", reason: verdict.reason }));
    const outcome = isExclusive(operation.type) ? "confirmed" : "accepted";
    const result = tx.record({ ...base, outcome }, entry);
    cache.model = verdict.model;
    cache.head = result.seq;
    return publicResult(result);
  }

  return Object.freeze({
    submit: (actorId, clientId, rawOps) => {
      const run = store.transaction((tx) => {
        const operations = parseBatch(clientId, rawOps);
        bindDevice(tx, actorId, clientId);
        catchUp(tx);
        checkBatchOrder(tx, clientId, operations);
        return operations.map((operation) => process(tx, actorId, clientId, operation));
      });
      return run.catch((error) => {
        Object.assign(cache, { model: emptyModel(), head: 0 });
        throw error;
      });
    },
    read: (afterSeq, limit) =>
      store.transaction((tx) => ({ entries: tx.read(afterSeq, limit), head: tx.head() })),
    state: () =>
      store.transaction((tx) => {
        catchUp(tx);
        return toState(cache.model);
      }),
  });
}
