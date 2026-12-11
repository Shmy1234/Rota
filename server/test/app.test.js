import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createLedger, createReplica, httpTransport, memoryLedgerStore, memoryReplicaStore } from "@rota/sync";
import { buildApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { readConfig } from "../src/config.js";
import { createLoginThrottle } from "../src/throttle.js";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/cafe.json", import.meta.url), "utf8"));
const SECRET = "test-secret-with-more-than-32-bytes-in-it";
const NOW = Date.UTC(2030, 0, 1, 12, 0);
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-08T19:00:00Z",
  end: "2030-01-08T22:00:00Z", capacity: 1, undesirable: true };

async function start() {
  const clock = { now: () => NOW };
  const config = readConfig({ TOKEN_SECRET: SECRET, LOG_LEVEL: "silent" });
  const org = { ...fixture.org, people: fixture.people };
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock });
  const auth = await createAuth({ people: fixture.people, secret: SECRET, clock, throttle: createLoginThrottle(clock) });
  const app = buildApp({ config, org, ledger, auth });
  const request = async (url, { token, body, method } = {}) => {
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    return app.inject({ url, method: method ?? (body ? "POST" : "GET"), headers, payload: body });
  };
  const fetch = async (url, init = {}) => {
    const { pathname, search } = new URL(url);
    const response = await app.inject({ url: pathname + search, method: init.method ?? "GET",
      headers: init.headers, payload: init.body });
    return { ok: response.statusCode < 400, status: response.statusCode, text: async () => response.body };
  };
  const login = async (username, password) => (await request("/v1/auth/login", { body: { username, password } })).json();
  return { app, request, fetch, login, clock };
}

async function device(env, username, password, clientId) {
  const { token, person } = await env.login(username, password);
  const transport = httpTransport({ baseUrl: "http://rota.test", token, fetch: env.fetch });
  const replica = await createReplica({ clientId, actorId: person.id,
    store: memoryReplicaStore(), clock: env.clock });
  return { replica, transport };
}

test("configuration without a long enough secret is refused", () => {
  assert.throws(() => readConfig({ TOKEN_SECRET: "short" }), /TOKEN_SECRET/);
});

test("login returns a token, wrong passwords share one refusal and protected routes need it", async () => {
  const env = await start();
  const ok = await env.login("cal", "demo-cal-2030");
  assert.deepEqual(ok.person, { id: "p03", kind: "staff" });
  const wrong = await env.request("/v1/auth/login", { body: { username: "cal", password: "nope" } });
  const unknown = await env.request("/v1/auth/login", { body: { username: "nobody", password: "nope" } });
  assert.deepEqual([wrong.statusCode, wrong.json()], [unknown.statusCode, unknown.json()]);
  assert.equal((await env.request("/v1/state")).statusCode, 401);
  assert.equal((await env.request("/v1/state", { token: ok.token })).statusCode, 200);
  assert.equal((await env.request("/v1/health")).statusCode, 200);
});

test("ten failed logins throttle a username", async () => {
  const env = await start();
  for (let i = 0; i < 10; i += 1) await env.login("dee", "nope");
  const blocked = await env.request("/v1/auth/login", { body: { username: "dee", password: "demo-dee-2030" } });
  assert.equal(blocked.statusCode, 429);
});

test("two offline claims for the last slot confirm exactly one over HTTP", async () => {
  const env = await start();
  const manager = await device(env, "maya", "demo-maya-2030", "phone-m01");
  await manager.replica.submit({ type: "create_shift", payload: SHIFT });
  await manager.replica.sync(manager.transport);
  const cal = await device(env, "cal", "demo-cal-2030", "phone-p03");
  const dee = await device(env, "dee", "demo-dee-2030", "phone-p04");
  for (const who of [cal, dee]) await who.replica.sync(who.transport);
  await cal.replica.submit({ type: "claim_shift", payload: { shiftId: "s1", personId: "p03" } });
  await dee.replica.submit({ type: "claim_shift", payload: { shiftId: "s1", personId: "p04" } });
  for (const who of [cal, dee]) await who.replica.sync(who.transport);
  const statuses = [cal, dee].map((who) => who.replica.status(1));
  assert.deepEqual(statuses.map((s) => s.status).sort(), ["confirmed", "rejected"]);
  assert.equal(statuses.find((s) => s.status === "rejected").reason, "capacity_full");
});

test("malformed, oversized and out-of-range requests are refused", async () => {
  const env = await start();
  const { token } = await env.login("cal", "demo-cal-2030");
  const post = (payload) => env.app.inject({ url: "/v1/ops", method: "POST", payload,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  assert.equal((await post("{")).statusCode, 400);
  assert.equal((await post(JSON.stringify({ clientId: "c", ops: [{}] }))).statusCode, 400);
  assert.equal((await post(JSON.stringify({ clientId: "c", ops: new Array(501).fill({}) }))).statusCode, 413);
  assert.equal((await env.request("/v1/ops?after=0&limit=1001", { token })).statusCode, 400);
});
