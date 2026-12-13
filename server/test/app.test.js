import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLedger, createReplica, httpTransport, memoryLedgerStore, memoryReplicaStore } from "@rota/sync";
import { buildApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { readConfig } from "../src/config.js";
import { fileJournal } from "../src/journalFile.js";
import { createLoginThrottle } from "../src/throttle.js";
import { TOKEN_LIFETIME_SECONDS } from "../src/tokens.js";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/cafe.json", import.meta.url), "utf8"));
const SECRET = "test-secret-with-more-than-32-bytes-in-it";
const NOW = Date.UTC(2030, 0, 1, 12, 0);
const SHIFT = { shiftId: "s1", role: "barista", start: "2030-01-08T19:00:00Z",
  end: "2030-01-08T22:00:00Z", capacity: 1, undesirable: true };

async function start(options = {}) {
  const world = { nowMs: NOW };
  const clock = { now: () => world.nowMs };
  const config = readConfig({ TOKEN_SECRET: SECRET, LOG_LEVEL: options.logLevel ?? "silent" });
  const org = { ...fixture.org, people: fixture.people };
  const store = options.journal ? memoryLedgerStore(options.journal) : memoryLedgerStore();
  const ledger = createLedger({ org, store, clock });
  const auth = await createAuth({ people: fixture.people, secret: SECRET, clock, throttle: createLoginThrottle(clock) });
  const app = buildApp({ config, org, ledger, auth, loggerStream: options.loggerStream });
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
  return { app, request, fetch, login, clock, world };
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

test("expired, tampered, and non-Bearer tokens are refused while valid login handles malformed input", async () => {
  const env = await start();
  const { token } = await env.login("cal", "demo-cal-2030");
  assert.equal((await env.request("/v1/state", { token })).statusCode, 200);
  assert.equal((await env.request("/v1/state", { token: `${token}x` })).statusCode, 401);
  const nonBearer = await env.app.inject({ url: "/v1/state", headers: { authorization: `Token ${token}` } });
  assert.equal(nonBearer.statusCode, 401);
  const badLogin = await env.request("/v1/auth/login", { body: { username: 123, password: null } });
  assert.equal(badLogin.statusCode, 400);

  env.world.nowMs += TOKEN_LIFETIME_SECONDS * 1000;
  assert.equal((await env.request("/v1/state", { token })).statusCode, 401);
});

test("login throttling isolates usernames and expires after the 15-minute window", async () => {
  const env = await start();
  for (let i = 0; i < 10; i += 1) await env.login("dee", "nope");
  const blocked = await env.request("/v1/auth/login", { body: { username: "dee", password: "demo-dee-2030" } });
  assert.equal(blocked.statusCode, 429);
  const unaffected = await env.request("/v1/auth/login", { body: { username: "cal", password: "demo-cal-2030" } });
  assert.equal(unaffected.statusCode, 200);

  env.world.nowMs += 15 * 60 * 1000 + 1;
  const unblocked = await env.request("/v1/auth/login", { body: { username: "dee", password: "demo-dee-2030" } });
  assert.equal(unblocked.statusCode, 200);
});

test("HTTP sync routes enforce device binding, sequence order, idempotency, body limits, and CORS", async () => {
  const env = await start();
  const maya = await env.login("maya", "demo-maya-2030");
  const cal = await env.login("cal", "demo-cal-2030");
  const op1 = {
    clientSeq: 1,
    hlc: { wallMs: NOW + 1, counter: 0 },
    observedSeq: 0,
    type: "create_shift",
    payload: SHIFT,
  };
  const first = await env.request("/v1/ops", { token: maya.token, body: { clientId: "dev-1", ops: [op1] } });
  assert.equal(first.statusCode, 200);

  const hijacked = await env.request("/v1/ops", { token: cal.token, body: { clientId: "dev-1", ops: [] } });
  assert.equal(hijacked.statusCode, 403);
  assert.equal(hijacked.json().error, "device_bound");

  const gap = await env.request("/v1/ops", {
    token: maya.token,
    body: { clientId: "dev-1", ops: [{ ...op1, clientSeq: 3 }] },
  });
  assert.equal(gap.statusCode, 409);
  assert.equal(gap.json().error, "sequence_gap");

  const mismatch = await env.request("/v1/ops", {
    token: maya.token,
    body: { clientId: "dev-1", ops: [{ ...op1, payload: { ...SHIFT, capacity: 3 } }] },
  });
  assert.equal(mismatch.statusCode, 409);
  assert.equal(mismatch.json().error, "idempotency_mismatch");

  assert.equal((await env.request("/v1/ops?after=-1&limit=10", { token: maya.token })).statusCode, 400);
  assert.equal((await env.request("/v1/ops?after=0&limit=0", { token: maya.token })).statusCode, 400);
  assert.equal((await env.request("/v1/ops?after=abc&limit=10", { token: maya.token })).statusCode, 400);

  const huge = await env.app.inject({
    url: "/v1/ops",
    method: "POST",
    headers: { authorization: `Bearer ${maya.token}`, "content-type": "application/json" },
    payload: JSON.stringify({ clientId: "dev-2", ops: [], padding: "x".repeat(1024 * 1024 + 64) }),
  });
  assert.equal(huge.statusCode, 413);

  const preflight = await env.app.inject({ url: "/v1/ops", method: "OPTIONS" });
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["vary"], "origin");
  assert.ok(preflight.headers["access-control-allow-origin"]);
});

test("fileJournal replays acknowledged operations and device bindings across server restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rota-journal-"));
  const file = join(dir, "ledger.ndjson");
  try {
    const first = await start({ journal: fileJournal(file) });
    const manager = await device(first, "maya", "demo-maya-2030", "persist-m01");
    await manager.replica.submit({ type: "create_shift", payload: SHIFT });
    await manager.replica.sync(manager.transport);

    const cal = await device(first, "cal", "demo-cal-2030", "persist-p03");
    await cal.replica.sync(cal.transport);
    await cal.replica.submit({ type: "claim_shift", payload: { shiftId: "s1", personId: "p03" } });
    await cal.replica.sync(cal.transport);

    const restarted = await start({ journal: fileJournal(file) });
    const mayaSession = await restarted.login("maya", "demo-maya-2030");
    const stateRes = await restarted.request("/v1/state", { token: mayaSession.token });
    assert.equal(stateRes.statusCode, 200);
    const state = stateRes.json();
    assert.deepEqual(Object.keys(state.shifts), ["s1"]);
    assert.deepEqual(state.assignments, [{ shiftId: "s1", personId: "p03" }]);

    const opsRes = await restarted.request("/v1/ops?after=0&limit=10", { token: mayaSession.token });
    assert.equal(opsRes.json().head, 2);

    const calSession = await restarted.login("cal", "demo-cal-2030");
    const stolen = await restarted.request("/v1/ops", { token: calSession.token, body: { clientId: "persist-m01", ops: [] } });
    assert.equal(stolen.statusCode, 403);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("refresh rotates once, survives access expiry and respects logout and absolute expiry", async () => {
  const env = await start();
  const login = () => env.login("cal", "demo-cal-2030");
  const refresh = (refreshToken) => env.request("/v1/auth/refresh", { body: { refreshToken } });
  const first = await login();
  env.world.nowMs += TOKEN_LIFETIME_SECONDS * 1000;
  const results = await Promise.all([refresh(first.refreshToken), refresh(first.refreshToken)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 401]);
  const next = results.find(r => r.statusCode === 200).json();
  assert.notEqual(next.refreshToken, first.refreshToken);
  assert.equal((await env.request("/v1/state", { token: next.token })).statusCode, 200);
  await env.request("/v1/auth/logout", { body: { refreshToken: next.refreshToken } });
  assert.equal((await refresh(next.refreshToken)).statusCode, 401);
  const last = await login();
  env.world.nowMs = Date.parse(last.refreshExpiresAt);
  assert.equal((await refresh(last.refreshToken)).statusCode, 401);
  await env.app.close();
});

test("captured auth and request logs omit passwords, hashes, tokens and the token secret", async () => {
  const chunks = [];
  const loggerStream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString("utf8"));
      callback();
    },
  });
  const env = await start({ logLevel: "info", loggerStream });
  const ok = await env.login("cal", "demo-cal-2030");
  await env.request("/v1/auth/login", { body: { username: "cal", password: "wrong-password-secret-42" } });
  await env.request("/v1/auth/login", { body: { username: "ghost", password: "unknown-password-secret-99" } });
  await env.request("/v1/state", { token: ok.token });
  await env.request("/v1/state", { token: `${ok.token}x` });
  const refreshed = (await env.request("/v1/auth/refresh", { body: { refreshToken: ok.refreshToken } })).json();
  await env.request("/v1/auth/logout", { body: { refreshToken: refreshed.refreshToken } });
  for (let i = 0; i < 10; i += 1) {
    await env.request("/v1/auth/login", { body: { username: "dee", password: "bad-throttle-password-77" } });
  }
  await env.request("/v1/auth/login", { body: { username: "dee", password: "demo-dee-2030" } });
  await env.app.close();

  const captured = chunks.join("");
  const lines = captured.trim().split(/\r?\n/).filter(Boolean);
  assert.ok(lines.length > 0);
  for (const line of lines) JSON.parse(line);
  const forbidden = [
    SECRET,
    "demo-cal-2030",
    "demo-dee-2030",
    "wrong-password-secret-42",
    "unknown-password-secret-99",
    "bad-throttle-password-77",
    ok.token,
    ok.refreshToken,
    refreshed.token,
    refreshed.refreshToken,
    "$argon2",
  ];
  for (const secret of forbidden) {
    assert.ok(!captured.includes(secret), `captured logs must not contain ${secret.slice(0, 12)}`);
  }
});
