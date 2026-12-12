import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { forgetSession, isExpired, loadSession, saveSession, signIn, tokenFor } from "../src/session.js";

const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

function database() {
  const native = new DatabaseSync(":memory:");
  return {
    native,
    execAsync: async (sql) => native.exec(sql),
    getFirstAsync: async (sql, ...args) => native.prepare(sql).get(...args),
    runAsync: async (sql, ...args) => native.prepare(sql).run(...args),
  };
}

function secureStore() {
  const items = new Map();
  return {
    items,
    getItemAsync: async (key) => items.get(key) ?? null,
    setItemAsync: async (key, value) => { items.set(key, value); },
    deleteItemAsync: async (key) => { items.delete(key); },
  };
}

const SESSION = { baseUrl: "http://h:1", token: "t", personId: "p1", expiresAt: "2030-01-01T13:00:00.000Z", org: {} };

test("sign in returns the session with expiry and org and refuses bad credentials", async () => {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url.endsWith("/v1/auth/login")) {
      return reply(200, { token: "t", expiresAt: SESSION.expiresAt, person: { id: "p1" } })();
    }
    return reply(200, { org: {} })();
  };
  assert.deepEqual(await signIn({ baseUrl: "http://h:1", username: "cal", password: "pw", fetch }), SESSION);
  assert.deepEqual(calls, ["http://h:1/v1/auth/login", "http://h:1/v1/org"]);
  await assert.rejects(signIn({ baseUrl: "http://h:1", username: "x", password: "y",
    fetch: reply(401, { error: "invalid_credentials" }) }), /invalid_credentials/);
});

test("the token lives only in secure storage and the session reopens offline", async () => {
  const db = database();
  const secrets = secureStore();
  await saveSession(db, secrets, SESSION);
  const row = db.native.prepare("SELECT data FROM sessions").get();
  assert.equal(row.data.includes('"t"'), false);
  assert.deepEqual(await loadSession(db, secrets), SESSION);
  await forgetSession(db, secrets);
  assert.equal(await loadSession(db, secrets), undefined);
  assert.equal(secrets.items.size, 0);
});

test("a legacy session row with a token is moved into secure storage", async () => {
  const db = database();
  const secrets = secureStore();
  await db.execAsync("CREATE TABLE sessions (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)");
  await db.runAsync("INSERT INTO sessions (id, data) VALUES (1, ?)", JSON.stringify(SESSION));
  assert.deepEqual(await loadSession(db, secrets), SESSION);
  assert.equal(db.native.prepare("SELECT data FROM sessions").get().data.includes('"t"'), false);
});

test("an expired or missing token is never sent and asks for sign-in", async () => {
  const before = Date.parse(SESSION.expiresAt) - 120_000;
  assert.equal(isExpired(SESSION, before), false);
  assert.equal(isExpired(SESSION, Date.parse(SESSION.expiresAt) - 30_000), true);
  assert.equal(isExpired({ ...SESSION, expiresAt: "nonsense" }, before), true);
  assert.equal(tokenFor(SESSION, before), "t");
  assert.equal(tokenFor(SESSION, Date.parse(SESSION.expiresAt)), undefined);
  assert.equal(tokenFor({ ...SESSION, token: undefined }, before), undefined);
});

test("renewal rotates both secrets without putting either in the offline database", async () => {
  const db = database();
  const secrets = secureStore();
  const saved = { ...SESSION, refreshToken: "old-refresh" };
  await saveSession(db, secrets, saved);
  const { renew } = await import("../src/session.js");
  const fresh = await renew(saved, reply(200, {
    token: "new-access", refreshToken: "new-refresh", person: { id: saved.personId }, expiresAt: saved.expiresAt,
  }), db, secrets);
  assert.equal(fresh.refreshToken, "new-refresh");
  assert.deepEqual(await loadSession(db, secrets), fresh);
  assert.doesNotMatch(db.native.prepare("SELECT data FROM sessions").get().data, /new-access|refresh/);
  await assert.rejects(renew(fresh, reply(401, { error: "invalid_refresh" }), db, secrets), /invalid_refresh/);
  await forgetSession(db, secrets);
  assert.equal(secrets.items.size, 0);
});
