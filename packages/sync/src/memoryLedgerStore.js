function createTransaction(data) {
  return {
    clientPerson: (clientId) => data.clients.get(clientId),
    bindClient: (clientId, personId) => data.clients.set(clientId, personId),
    outcomeOf: (clientId, clientSeq) => data.outcomes.get(`${clientId}#${clientSeq}`),
    lastClientSeq: (clientId) => data.lastSeqs.get(clientId) ?? 0,
    head: () => data.log.length,
    read: (afterSeq, limit) => data.log.slice(afterSeq, afterSeq + limit),
    record(outcome, entry) {
      const stored = entry ? Object.freeze({ ...entry, seq: data.log.length + 1 }) : undefined;
      if (stored) data.log.push(stored);
      const result = Object.freeze({ ...outcome, ...(stored ? { seq: stored.seq } : {}) });
      data.outcomes.set(`${outcome.clientId}#${outcome.clientSeq}`, result);
      data.lastSeqs.set(outcome.clientId, outcome.clientSeq);
      return result;
    },
  };
}

export function memoryLedgerStore() {
  const data = { clients: new Map(), outcomes: new Map(), lastSeqs: new Map(), log: [] };
  let queue = Promise.resolve();
  return Object.freeze({
    transaction(work) {
      const run = queue.then(() => work(createTransaction(data)));
      queue = run.catch(() => undefined);
      return run;
    },
  });
}
