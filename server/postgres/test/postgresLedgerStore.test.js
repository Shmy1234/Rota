import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { createLedger, DeviceBoundError, IdempotencyMismatchError, SequenceGapError } from "@rota/sync";
import { runLedgerStoreContract } from "../../../packages/sync/test/ledgerStoreContract.js";
import { listMigrations } from "../src/migrations.js";
import { postgresLedgerStore } from "../src/postgresLedgerStore.js";
import { startCluster } from "./cluster.js";

const NOW = Date.UTC(2030, 0, 1, 12);
const ORG = {
  timezone: "UTC", minRestMinutes: 600, roles: ["barista"],
  people: [
    { id: "m1", name: "Maya", kind: "manager", roles: [], maxWeeklyMinutes: 2400 },
    ...Array.from({ length: 8 }, (_, i) =>
      ({ id: `p${i}`, name: `P${i}`, kind: "staff", roles: ["barista"], maxWeeklyMinutes: 1200 })),
  ],
};
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-08T07:00:00Z",
  end: "2030-01-08T13:00:00Z", capacity: 1, undesirable: false };
const op = (clientSeq, type, payload) =>
  ({ clientSeq, hlc: { wallMs: NOW + clientSeq, counter: 0 }, observedSeq: 0, type, payload });
const claim = (clientSeq, personId) => op(clientSeq, "claim_shift", { shiftId: "s1", personId });

const cluster = await startCluster();
let databases = 0;
const opened = [];
after(async () => {
  await Promise.all(opened.map((store) => store.close()));
  cluster?.stop();
});

async function freshDatabase() {
  databases += 1;
  const name = `rota_test_${databases}`;
  cluster.createDatabase(name);
  return cluster.url(name);
}

async function open(url) {
  const store = await postgresLedgerStore({ connectionString: url });
  opened.push(store);
  return { store, ledger: createLedger({ org: ORG, store, clock: { now: () => NOW } }) };
}

const skip = () => (cluster ? false : "PostgreSQL binaries not found (set PG_BIN)");

test("outcomes, bindings and idempotent replays persist across store instances", { skip: skip() }, async () => {
  const url = await freshDatabase();
  const first = await open(url);
  await first.ledger.submit("m1", "dm", [op(1, "create_shift", SHIFT)]);
  const won = await first.ledger.submit("p1", "d1", [claim(1, "p1")]);
  const lost = await first.ledger.submit("p2", "d2", [claim(1, "p2")]);
  const second = await open(url);
  assert.deepEqual(await second.ledger.state(), await first.ledger.state());
  assert.deepEqual(await second.ledger.read(0, 10), await first.ledger.read(0, 10));
  assert.deepEqual(await second.ledger.submit("p2", "d2", [claim(1, "p2")]), lost);
  assert.deepEqual(await second.ledger.submit("p1", "d1", [claim(1, "p1")]), won);
  await assert.rejects(second.ledger.submit("p1", "d1", [claim(1, "p3")]), IdempotencyMismatchError);
  await assert.rejects(second.ledger.submit("p3", "d1", []), DeviceBoundError);
});

test("a refused batch and a throwing transaction roll back in the database", { skip: skip() }, async () => {
  const { store, ledger } = await open(await freshDatabase());
  await assert.rejects(ledger.submit("p1", "d1", [op(2, "create_shift", SHIFT)]), SequenceGapError);
  assert.deepEqual(await ledger.submit("p2", "d1", []), []);
  await assert.rejects(store.transaction(async (tx) => {
    await tx.record({ clientId: "d1", clientSeq: 1, outcome: "accepted" }, { type: "x" });
    throw new Error("boom");
  }), /boom/);
  assert.equal(await store.transaction((tx) => tx.head()), 0);
  assert.equal(await store.transaction((tx) => tx.outcomeOf("d1", 1)), undefined);
});

test("concurrent claims from separate server instances confirm exactly one holder", { skip: skip() }, async () => {
  const url = await freshDatabase();
  const servers = await Promise.all(Array.from({ length: 4 }, () => open(url)));
  await servers[0].ledger.submit("m1", "dm", [op(1, "create_shift", SHIFT)]);
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    servers[i % 4].ledger.submit(`p${i}`, `d${i}`, [claim(1, `p${i}`)])));
  const outcomes = results.map(([result]) => result.outcome);
  assert.equal(outcomes.filter((outcome) => outcome === "confirmed").length, 1);
  assert.equal(outcomes.filter((outcome) => outcome === "rejected").length, 7);
  const seqs = (await servers[3].ledger.read(0, 50)).entries.map((entry) => entry.seq);
  assert.deepEqual(seqs, [1, 2]);
  for (const server of servers) assert.equal((await server.ledger.state()).assignments.length, 1);
});

test("offline accept and withdrawal keep one verdict after reconnect and restart", { skip: skip() }, async () => {
  const url = await freshDatabase();
  const { ledger } = await open(url);
  await ledger.submit("m1", "manager", [op(1, "create_shift", SHIFT),
    op(2, "assign", { shiftId: "s1", personId: "p1" })]);
  await ledger.submit("p1", "offer", [op(1, "propose_swap", {
    swapId: "w1", shiftId: "s1", toPersonId: "p2", counterShiftId: null,
  })]);
  const accept = [op(1, "accept_swap", { swapId: "w1" })];
  const withdraw = [op(3, "withdraw_swap", { swapId: "w1" })];
  const accepted = await ledger.submit("p2", "phone", accept);
  const restarted = (await open(url)).ledger;
  const refused = await restarted.submit("m1", "manager", withdraw);
  assert.equal(accepted[0].outcome, "confirmed");
  assert.equal(refused[0].reason, "swap_closed");
  assert.deepEqual(await restarted.submit("p2", "phone", accept), accepted);
  const state = await restarted.state();
  assert.equal(state.swaps.w1.status, "accepted");
  assert.deepEqual(state.assignments, [{ shiftId: "s1", personId: "p2" }]);
});

test("versioned migrations apply once in order and remain idempotent across restarts", { skip: skip() }, async () => {
  const url = await freshDatabase();
  await open(url);
  await open(url);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const applied = await client.query("SELECT version FROM schema_migrations ORDER BY version");
    assert.deepEqual(applied.rows.map((row) => row.version), listMigrations());
    assert.ok(applied.rows.length >= 2);
  } finally {
    await client.end();
  }
});

test("assignment exclusion constraint rejects overlapping intervals directly in PostgreSQL", { skip: skip() }, async () => {
  const url = await freshDatabase();
  await open(url);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      "INSERT INTO rota_assignments (shift_id, person_id, starts_at, ends_at) VALUES ($1, $2, $3, $4)",
      ["s1", "p1", "2030-01-08T07:00:00Z", "2030-01-08T13:00:00Z"],
    );
    await assert.rejects(
      client.query(
        "INSERT INTO rota_assignments (shift_id, person_id, starts_at, ends_at) VALUES ($1, $2, $3, $4)",
        ["s2", "p1", "2030-01-08T12:00:00Z", "2030-01-08T16:00:00Z"],
      ),
      (error) => error.code === "23P01",
    );
    await client.query(
      "INSERT INTO rota_assignments (shift_id, person_id, starts_at, ends_at) VALUES ($1, $2, $3, $4)",
      ["s3", "p1", "2030-01-08T13:00:00Z", "2030-01-08T17:00:00Z"],
    );
    await client.query(
      "INSERT INTO rota_assignments (shift_id, person_id, starts_at, ends_at) VALUES ($1, $2, $3, $4)",
      ["s2", "p2", "2030-01-08T12:00:00Z", "2030-01-08T16:00:00Z"],
    );
  } finally {
    await client.end();
  }
});

runLedgerStoreContract("postgresLedgerStore", async () => {
  const store = await postgresLedgerStore({ connectionString: await freshDatabase() });
  opened.push(store);
  return { store };
}, { skip: skip() });
