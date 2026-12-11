export function directTransport(ledger, actorId) {
  return Object.freeze({
    push: (clientId, ops) => ledger.submit(actorId, clientId, ops),
    pull: (afterSeq, limit) => ledger.read(afterSeq, limit),
  });
}
