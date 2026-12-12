import { SESSION_SCHEMA, sessionQueries } from "../../src/sessions.js";
import pg from "pg";

const LEDGER_LOCK = 7_420_117;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS rota_clients (client_id TEXT PRIMARY KEY, person_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rota_outcomes (client_id TEXT NOT NULL, client_seq INTEGER NOT NULL,
  data JSONB NOT NULL, PRIMARY KEY (client_id, client_seq));
CREATE TABLE IF NOT EXISTS rota_log (seq BIGINT PRIMARY KEY, data JSONB NOT NULL);
`;

const one = async (client, sql, params) => (await client.query(sql, params)).rows[0];

function createTransaction(client) {
  const head = async () => Number((await one(client, "SELECT COALESCE(MAX(seq), 0) AS n FROM rota_log")).n);
  return {
    clientPerson: async (clientId) =>
      (await one(client, "SELECT person_id FROM rota_clients WHERE client_id = $1", [clientId]))?.person_id,
    bindClient: (clientId, personId) =>
      client.query("INSERT INTO rota_clients (client_id, person_id) VALUES ($1, $2)", [clientId, personId]),
    outcomeOf: async (clientId, clientSeq) => {
      const row = await one(client, "SELECT data FROM rota_outcomes WHERE client_id = $1 AND client_seq = $2",
        [clientId, clientSeq]);
      return row ? Object.freeze(row.data) : undefined;
    },
    lastClientSeq: async (clientId) =>
      Number((await one(client, "SELECT COALESCE(MAX(client_seq), 0) AS n FROM rota_outcomes WHERE client_id = $1",
        [clientId])).n),
    head,
    read: async (afterSeq, limit) =>
      (await client.query("SELECT data FROM rota_log WHERE seq > $1 ORDER BY seq LIMIT $2", [afterSeq, limit]))
        .rows.map((row) => Object.freeze(row.data)),
    async record(outcome, entry) {
      const stored = entry ? { ...entry, seq: (await head()) + 1 } : undefined;
      if (stored) await client.query("INSERT INTO rota_log (seq, data) VALUES ($1, $2)", [stored.seq, stored]);
      const result = { ...outcome, ...(stored ? { seq: stored.seq } : {}) };
      await client.query("INSERT INTO rota_outcomes (client_id, client_seq, data) VALUES ($1, $2, $3)",
        [outcome.clientId, outcome.clientSeq, result]);
      return Object.freeze(result);
    },
  };
}

async function inTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LEDGER_LOCK]);
    const result = await work(createTransaction(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function postgresLedgerStore({ connectionString, max = 4 }) {
  const pool = new pg.Pool({ connectionString, max });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LEDGER_LOCK]);
    await client.query(SCHEMA + SESSION_SCHEMA);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LEDGER_LOCK]);
    client.release();
  }
  let queue = Promise.resolve();
  return Object.freeze({
    sessions: sessionQueries((sql, params) => {
      let index = 0;
      return one(pool, sql.replaceAll("?", () => "$" + ++index), params);
    }),
    transaction(work) {
      const run = queue.then(() => inTransaction(pool, work));
      queue = run.catch(() => undefined);
      return run;
    },
    close: () => pool.end(),
  });
}
