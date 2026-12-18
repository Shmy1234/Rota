import { sessionQueries } from "../../src/sessions.js";
import pg from "pg";
import { runMigrations } from "./migrations.js";

const LEDGER_LOCK = 7_420_117;

const one = async (client, sql, params) => (await client.query(sql, params)).rows[0];

async function assignShift(client, shiftId, personId, ignoreExisting = false) {
  const shift = await one(client, "SELECT starts_at, ends_at FROM rota_shifts WHERE id = $1", [shiftId]);
  if (!shift) return;
  const suffix = ignoreExisting ? " ON CONFLICT (shift_id, person_id) DO NOTHING" : "";
  await client.query(
    `INSERT INTO rota_assignments (shift_id, person_id, starts_at, ends_at) VALUES ($1, $2, $3, $4)${suffix}`,
    [shiftId, personId, shift.starts_at, shift.ends_at],
  );
}

async function applySwap(client, swapId) {
  const swap = await one(
    client,
    "SELECT from_person_id, shift_id, to_person_id, counter_shift_id FROM rota_swaps WHERE id = $1",
    [swapId],
  );
  if (!swap) return;
  await client.query("DELETE FROM rota_assignments WHERE shift_id = $1 AND person_id = $2",
    [swap.shift_id, swap.from_person_id]);
  if (swap.counter_shift_id) {
    await client.query("DELETE FROM rota_assignments WHERE shift_id = $1 AND person_id = $2",
      [swap.counter_shift_id, swap.to_person_id]);
  }
  await assignShift(client, swap.shift_id, swap.to_person_id);
  if (swap.counter_shift_id) {
    await assignShift(client, swap.counter_shift_id, swap.from_person_id);
  }
}

async function projectEntry(client, entry) {
  const p = entry.payload;
  if (!p) return;
  if (entry.type === "create_shift") {
    await client.query(
      "INSERT INTO rota_shifts (id, starts_at, ends_at, cancelled) VALUES ($1, $2, $3, FALSE)",
      [p.shiftId, p.start, p.end],
    );
  } else if (entry.type === "cancel_shift") {
    await client.query("UPDATE rota_shifts SET cancelled = TRUE WHERE id = $1", [p.shiftId]);
    await client.query("DELETE FROM rota_assignments WHERE shift_id = $1", [p.shiftId]);
  } else if (entry.type === "claim_shift" || entry.type === "assign") {
    await assignShift(client, p.shiftId, p.personId);
  } else if (entry.type === "unassign") {
    await client.query("DELETE FROM rota_assignments WHERE shift_id = $1 AND person_id = $2", [p.shiftId, p.personId]);
  } else if (entry.type === "propose_swap") {
    await client.query(
      "INSERT INTO rota_swaps (id, from_person_id, shift_id, to_person_id, counter_shift_id) VALUES ($1, $2, $3, $4, $5)",
      [p.swapId, entry.actorId, p.shiftId, p.toPersonId, p.counterShiftId ?? null],
    );
  } else if (entry.type === "accept_swap") {
    await applySwap(client, p.swapId);
  } else if (entry.type === "publish_assignments") {
    for (const item of p.assignments) {
      await assignShift(client, item.shiftId, item.personId, true);
    }
  }
}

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
      if (stored) {
        await client.query("INSERT INTO rota_log (seq, data) VALUES ($1, $2)", [stored.seq, stored]);
        await projectEntry(client, stored);
      }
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
  pool.on("error", () => undefined);
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LEDGER_LOCK]);
    await runMigrations(client);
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
