const NO_JOURNAL = Object.freeze({ events: [], append: () => undefined });

function createTransaction(data, append) {
  return {
    clientPerson: (clientId) => data.clients.get(clientId),
    bindClient(clientId, personId) {
      append({ bind: [clientId, personId] });
      data.clients.set(clientId, personId);
    },
    outcomeOf: (clientId, clientSeq) => data.outcomes.get(`${clientId}#${clientSeq}`),
    lastClientSeq: (clientId) => data.lastSeqs.get(clientId) ?? 0,
    head: () => data.log.length,
    read: (afterSeq, limit) => data.log.slice(afterSeq, afterSeq + limit),
    record(outcome, entry) {
      append({ record: [outcome, entry ?? null] });
      const stored = entry ? Object.freeze({ ...entry, seq: data.log.length + 1 }) : undefined;
      if (stored) data.log.push(stored);
      const result = Object.freeze({ ...outcome, ...(stored ? { seq: stored.seq } : {}) });
      data.outcomes.set(`${outcome.clientId}#${outcome.clientSeq}`, result);
      data.lastSeqs.set(outcome.clientId, outcome.clientSeq);
      return result;
    },
  };
}

function replay(data, events) {
  const tx = createTransaction(data, NO_JOURNAL.append);
  for (const event of events) {
    if (event.bind) tx.bindClient(...event.bind);
    else tx.record(event.record[0], event.record[1] ?? undefined);
  }
}

export function memoryLedgerStore(journal = NO_JOURNAL) {
  const data = { clients: new Map(), outcomes: new Map(), lastSeqs: new Map(), log: [] };
  replay(data, journal.events);
  let queue = Promise.resolve();
  return Object.freeze({
    transaction(work) {
      const run = queue.then(() => work(createTransaction(data, journal.append)));
      queue = run.catch(() => undefined);
      return run;
    },
  });
}
