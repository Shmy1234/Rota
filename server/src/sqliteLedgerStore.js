import { DatabaseSync } from "node:sqlite";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
CREATE TABLE IF NOT EXISTS clients (client_id TEXT PRIMARY KEY, person_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outcomes (client_id TEXT NOT NULL, client_seq INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY (client_id, client_seq));
CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, data TEXT NOT NULL);
`;

function statements(db) {
  return {
    person: db.prepare("SELECT person_id FROM clients WHERE client_id = ?"),
    bind: db.prepare("INSERT INTO clients (client_id, person_id) VALUES (?, ?)"),
    outcome: db.prepare("SELECT data FROM outcomes WHERE client_id = ? AND client_seq = ?"),
    lastSeq: db.prepare("SELECT MAX(client_seq) AS seq FROM outcomes WHERE client_id = ?"),
    head: db.prepare("SELECT COUNT(*) AS n FROM log"),
    read: db.prepare("SELECT data FROM log WHERE seq > ? ORDER BY seq LIMIT ?"),
    saveOutcome: db.prepare("INSERT INTO outcomes (client_id, client_seq, data) VALUES (?, ?, ?)"),
    append: db.prepare("INSERT INTO log (seq, data) VALUES (?, ?)"),
  };
}

function createTransaction(sql) {
  const head = () => Number(sql.head.get().n);
  return {
    clientPerson: (clientId) => sql.person.get(clientId)?.person_id,
    bindClient: (clientId, personId) => sql.bind.run(clientId, personId),
    outcomeOf: (clientId, clientSeq) => {
      const row = sql.outcome.get(clientId, clientSeq);
      return row ? Object.freeze(JSON.parse(row.data)) : undefined;
    },
    lastClientSeq: (clientId) => Number(sql.lastSeq.get(clientId).seq ?? 0),
    head,
    read: (afterSeq, limit) => sql.read.all(afterSeq, limit).map((row) => Object.freeze(JSON.parse(row.data))),
    record(outcome, entry) {
      const stored = entry ? { ...entry, seq: head() + 1 } : undefined;
      if (stored) sql.append.run(stored.seq, JSON.stringify(stored));
      const result = { ...outcome, ...(stored ? { seq: stored.seq } : {}) };
      sql.saveOutcome.run(outcome.clientId, outcome.clientSeq, JSON.stringify(result));
      return Object.freeze(result);
    },
  };
}

export function sqliteLedgerStore(path) {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  const tx = createTransaction(statements(db));
  let queue = Promise.resolve();
  async function run(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = await work(tx);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return Object.freeze({
    transaction(work) {
      const result = queue.then(() => run(work));
      queue = result.catch(() => undefined);
      return result;
    },
    close: () => db.close(),
  });
}
