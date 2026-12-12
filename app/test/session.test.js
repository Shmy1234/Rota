import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { forgetSession, loadSession, saveSession, signIn } from "../src/session.js";

const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

function database() {
  const native = new DatabaseSync(":memory:");
  return {
    execAsync: async (sql) => native.exec(sql),
    getFirstAsync: async (sql, ...args) => native.prepare(sql).get(...args),
    runAsync: async (sql, ...args) => native.prepare(sql).run(...args),
  };
}

test("sign in returns the session with the org and refuses bad credentials", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(url);
    if (url.endsWith("/v1/auth/login")) return reply(200, { token: "t", person: { id: "p1" } })();
    return reply(200, { org: { people: [] } })();
  };
  const session = await signIn({ baseUrl: "http://h:1", username: "cal", password: "pw", fetch });
  assert.deepEqual(session, { baseUrl: "http://h:1", token: "t", personId: "p1", org: { people: [] } });
  assert.deepEqual(calls, ["http://h:1/v1/auth/login", "http://h:1/v1/org"]);
  await assert.rejects(signIn({ baseUrl: "http://h:1", username: "x", password: "y", fetch: reply(401, { error: "invalid_credentials" }) }),
    /invalid_credentials/);
});

test("a saved session reopens offline and can be forgotten", async () => {
  const db = database();
  assert.equal(await loadSession(db), undefined);
  await saveSession(db, { baseUrl: "http://h:1", token: "t", personId: "p1" });
  assert.deepEqual(await loadSession(db), { baseUrl: "http://h:1", token: "t", personId: "p1" });
  await forgetSession(db);
  assert.equal(await loadSession(db), undefined);
});
