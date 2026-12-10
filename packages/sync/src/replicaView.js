import { applyNonExclusive, isExclusive, replayEntry, toState } from "@rota/core";

function entryOf(data, operation) {
  return {
    actorId: data.actorId,
    clientId: data.clientId,
    clientSeq: operation.clientSeq,
    hlc: operation.hlc,
    type: operation.type,
    payload: operation.payload,
  };
}

function isUnpulledEdit(data, operation) {
  if (isExclusive(operation.type)) return false;
  if (operation.status === "pending") return true;
  return operation.status === "accepted" && operation.seq > data.cursor;
}

function applyLocal(model, org, entry) {
  if (org === undefined) return replayEntry(model, org, entry);
  const verdict = applyNonExclusive(model, org, entry);
  return verdict.ok ? verdict.model : model;
}

export function localModel(data, org, confirmed) {
  return data.ops
    .filter((operation) => isUnpulledEdit(data, operation))
    .reduce((model, operation) => applyLocal(model, org, entryOf(data, operation)), confirmed);
}

const summary = ({ clientSeq, type, payload }) => ({ clientSeq, type, payload });

export function buildView(data, org, confirmed) {
  const pending = data.ops.filter((op) => op.status === "pending" && isExclusive(op.type));
  const rejected = data.ops.filter((op) => op.status === "rejected");
  return {
    confirmed: toState(confirmed),
    local: toState(localModel(data, org, confirmed)),
    pending: pending.map(summary),
    rejected: rejected.map((op) => ({ ...summary(op), reason: op.reason })),
  };
}

export function statusOf(data, clientSeq) {
  const operation = data.ops[clientSeq - 1];
  if (operation === undefined) throw new RangeError(`no operation ${clientSeq}`);
  const { status, seq, reason } = operation;
  return { status, ...(seq === undefined ? {} : { seq }), ...(reason === undefined ? {} : { reason }) };
}
