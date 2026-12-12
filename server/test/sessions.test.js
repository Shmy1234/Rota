import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadSession, renew } from "../../app/src/session.js";
import { createAuth } from "../src/auth.js";
import { createLoginThrottle } from "../src/throttle.js";
import { startCluster } from "../postgres/test/cluster.js";
import { postgresLedgerStore } from "../postgres/src/postgresLedgerStore.js";

async function exercise(open) {
  let now = Date.UTC(2030, 0, 1);
  const clock = { now: () => now };
  async function start() {
    const store = await open();
    const auth = await createAuth({
      people: [{ id: "p1", kind: "staff", username: "test", password: "password" }],
      secret: "durable-test-secret-with-at-least-32-bytes",
      clock, throttle: createLoginThrottle(clock), sessions: store.sessions,
    });
    return { ...auth, close: store.close };
  }
  const first = await start();
  const login = await first.login("test", "password");
  await first.close();
  now += 86400_000;
  const a = await start();
  const b = await start();
  let fresh;
  try {
    const results = await Promise.all([a.refresh(login.refreshToken), b.refresh(login.refreshToken)]);
    assert.equal(results.filter(Boolean).length, 1);
    const winner = results.find(Boolean);
    assert.equal(winner.refreshExpiresAt, login.refreshExpiresAt);
    const items = new Map();
    const secrets = {
      setItemAsync: async (key, value) => items.set(key, value),
      getItemAsync: async (key) => items.get(key),
    };
    let row;
    const db = { execAsync: async () => {}, runAsync: async (_, data) => { row = { data }; },
      getFirstAsync: async () => row };
    const session = { baseUrl: "http://localhost", personId: "p1", refreshToken: winner.refreshToken };
    fresh = await renew(session, async (_, init) => {
      const body = await b.refresh(JSON.parse(init.body).refreshToken);
      return { ok: !!body, json: async () => body };
    }, db, secrets);
    assert.deepEqual(await loadSession(db, secrets), fresh);
    await a.logout(fresh.refreshToken);
  } finally {
    await a.close();
    await b.close();
  }
  const reopened = await start();
  try {
    assert.equal(await reopened.refresh(login.refreshToken), undefined);
    assert.equal(await reopened.refresh(fresh.refreshToken), undefined);
    const last = await reopened.login("test", "password");
    now = Date.parse(last.refreshExpiresAt);
    assert.equal(await reopened.refresh(last.refreshToken), undefined);
  } finally {
    await reopened.close();
  }
  return login.refreshToken;
}

test("SQLite restart, competing rotation, native recovery and durable logout", async () => {
  const { sqliteSessions } = await import("../src/sessions.js");
  const dir = mkdtempSync(join(tmpdir(), "rota-sessions-"));
  const path = join(dir, "sessions.sqlite");
  try {
    const token = await exercise(() => sqliteSessions(path));
    assert.equal(readFileSync(path).includes(token), false);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("PostgreSQL restart, competing rotation, native recovery and durable logout", async (t) => {
  const cluster = await startCluster();
  if (!cluster) return t.skip("PostgreSQL binaries unavailable");
  try {
    cluster.createDatabase("sessions");
    await exercise(() => postgresLedgerStore({ connectionString: cluster.url("sessions") }));
  } finally {
    cluster.stop();
  }
});
