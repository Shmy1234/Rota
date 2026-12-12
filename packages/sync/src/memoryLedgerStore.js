const NO_JOURNAL = Object.freeze({ events: [], append: () => undefined });

function restoring(map, key) {
  const had = map.has(key);
  const previous = map.get(key);
  return () => (had ? map.set(key, previous) : map.delete(key));
}

function createTransaction(data, append, undo = []) {
  return {
    clientPerson: (clientId) => data.clients.get(clientId),
    bindClient(clientId, personId) {
      append({ bind: [clientId, personId] });
      undo.push(restoring(data.clients, clientId));
      data.clients.set(clientId, personId);
    },
    outcomeOf: (clientId, clientSeq) => data.outcomes.get(`${clientId}#${clientSeq}`),
    lastClientSeq: (clientId) => data.lastSeqs.get(clientId) ?? 0,
    head: () => data.log.length,
    read: (afterSeq, limit) => data.log.slice(afterSeq, afterSeq + limit),
    record(outcome, entry) {
      append({ record: [outcome, entry ?? null] });
      const key = `${outcome.clientId}#${outcome.clientSeq}`;
      const logLength = data.log.length;
      undo.push(restoring(data.outcomes, key), restoring(data.lastSeqs, outcome.clientId),
        () => { data.log.length = logLength; });
      const stored = entry ? Object.freeze({ ...entry, seq: data.log.length + 1 }) : undefined;
      if (stored) data.log.push(stored);
      const result = Object.freeze({ ...outcome, ...(stored ? { seq: stored.seq } : {}) });
      data.outcomes.set(key, result);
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

function commitEvents(journal, staged) {
  if (journal.commit) journal.commit(staged);
  else for (const event of staged) journal.append(event);
}

async function commitOrRollback(data, journal, work) {
  const staged = [];
  const undo = [];
  try {
    const result = await work(createTransaction(data, (event) => staged.push(event), undo));
    if (staged.length > 0) commitEvents(journal, staged);
    return result;
  } catch (error) {
    for (const revert of undo.reverse()) revert();
    throw error;
  }
}

export function memoryLedgerStore(journal = NO_JOURNAL) {
  const data = { clients: new Map(), outcomes: new Map(), lastSeqs: new Map(), log: [] };
  replay(data, journal.events);
  let queue = Promise.resolve();
  return Object.freeze({
    transaction(work) {
      const run = queue.then(() => commitOrRollback(data, journal, work));
      queue = run.catch(() => undefined);
      return run;
    },
  });
}
