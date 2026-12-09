import assert from "node:assert/strict";
import { test } from "node:test";
import { assertConverged } from "./support/assertions.js";
import { createDevice, normalize, readWholeLog } from "./support/devices.js";
import {
  credentials,
  engineOrg,
  fullDayWindows,
  MANAGER_ID,
  shiftOperation,
  staffIds,
  template,
  WEEK_DATES,
} from "./support/fixture.js";
import { hardConstraintViolations } from "./support/invariants.js";
import { pendingUntil } from "./support/pending.js";
import { baseSeed, createRandom } from "./support/random.js";
import {
  decodeToken,
  httpLedger,
  login,
  loginAll,
  mintToken,
  request,
  resetDatabase,
  serverEnvironment,
  startServer,
  startupOutcome,
  TEST_TOKEN_SECRET,
  wireOp,
  withServer,
} from "./support/server.js";
import { runHistory } from "./support/simulation.js";

const HTTP_HISTORIES = 10;
const HTTP_STEPS = 40;
const TOKEN_LIFETIME_SECONDS = 12 * 3600;
const CLOSE = shiftOperation("2030-01-07", template("close"));
const CLOSE_ID = CLOSE.payload.shiftId;

const pending = (timeout = 180_000) => pendingUntil("Milestone 1", { timeout });

function loadSync() {
  return import("@rota/sync");
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

async function httpDevice(sync, server, personId, token) {
  const transport = sync.httpTransport({ baseUrl: server.url, token, fetch: globalThis.fetch });
  const world = { nowMs: Date.now() };
  return createDevice(sync, world, { personId, transport, rng: createRandom(baseSeed()) });
}

async function managerWithCloseShift(sync, server) {
  const manager = await httpDevice(sync, server, MANAGER_ID, await login(server.url, MANAGER_ID));
  await manager.submit(CLOSE);
  await manager.sync();
  return manager;
}

function availabilityOps(personId, count) {
  return Array.from({ length: count }, (_, index) => {
    const date = WEEK_DATES[index % WEEK_DATES.length];
    const payload = { personId, date, windows: index % 2 === 0 ? fullDayWindows(date) : [] };
    return wireOp(index + 1, "set_availability", payload);
  });
}

async function head(server, token) {
  return (await request(server.url, "/v1/ops?after=0&limit=1", { token })).body.head;
}

test("login issues an expiring token and refuses a wrong password", pending(), async () => {
  await withServer(async (server) => {
    const ok = await request(server.url, "/v1/auth/login", { body: credentials("p03") });
    assert.equal(ok.status, 200);
    const claims = decodeToken(ok.body.token);
    assert.equal(claims.sub, "p03");
    assert.equal(claims.exp - claims.iat, TOKEN_LIFETIME_SECONDS);
    assert.equal(Date.parse(ok.body.expiresAt), claims.exp * 1000);
    assert.deepEqual(ok.body.person, { id: "p03", kind: "staff" });
    const wrong = { username: "cal", password: "not-the-password" };
    const unknown = { username: "nobody", password: "not-the-password" };
    for (const body of [wrong, unknown]) {
      const refused = await request(server.url, "/v1/auth/login", { body });
      assert.equal(refused.status, 401);
      assert.equal(refused.body.error, "invalid_credentials");
    }
  });
});

test("requests without a valid token are refused", pending(), async () => {
  await withServer(async (server) => {
    const health = await request(server.url, "/v1/health");
    assert.deepEqual([health.status, health.body], [200, { status: "ok" }]);
    const issuedAt = nowSeconds();
    const valid = mintToken({ sub: "p03", kind: "staff", iat: issuedAt, exp: issuedAt + 600 });
    assert.equal((await request(server.url, "/v1/state", { token: valid })).status, 200);
    const [header, payload, signature] = valid.split(".");
    const flipped = signature[5] === "A" ? "B" : "A";
    const tampered = `${header}.${payload}.${signature.slice(0, 5)}${flipped}${signature.slice(6)}`;
    const expiredClaims = { sub: "p03", kind: "staff", iat: issuedAt - 7200, exp: issuedAt - 60 };
    const freshClaims = { sub: "p03", kind: "staff", iat: issuedAt, exp: issuedAt + 600 };
    const refused = [
      undefined,
      tampered,
      mintToken(expiredClaims),
      mintToken(freshClaims, `${TEST_TOKEN_SECRET}-but-wrong`),
    ];
    for (const token of refused) {
      assert.equal((await request(server.url, "/v1/state", { token })).status, 401);
      assert.equal((await request(server.url, "/v1/ops?after=0", { token })).status, 401);
    }
  });
});

test("repeated failed logins are throttled", pending(), async () => {
  await withServer(async (server) => {
    const wrong = { username: "dee", password: "not-the-password" };
    for (let attempt = 0; attempt < 10; attempt += 1) {
      assert.equal((await request(server.url, "/v1/auth/login", { body: wrong })).status, 401);
    }
    assert.equal((await request(server.url, "/v1/auth/login", { body: wrong })).status, 429);
    const right = credentials("p04");
    assert.equal((await request(server.url, "/v1/auth/login", { body: right })).status, 429);
    const someoneElse = credentials("p05");
    assert.equal((await request(server.url, "/v1/auth/login", { body: someoneElse })).status, 200);
  });
});

test("staff cannot act for another person or reuse their device id", pending(), async () => {
  const sync = await loadSync();
  await withServer(async (server) => {
    await managerWithCloseShift(sync, server);
    const cal = await httpDevice(sync, server, "p03", await login(server.url, "p03"));
    await cal.sync();
    const claimFor = (personId) => ({
      type: "claim_shift",
      payload: { shiftId: CLOSE_ID, personId },
    });
    const forDee = await cal.submit(claimFor("p04"));
    const deesDay = { personId: "p04", date: "2030-01-07", windows: [] };
    const forDeesDay = await cal.submit({ type: "set_availability", payload: deesDay });
    const forSelf = await cal.submit(claimFor("p03"));
    await cal.sync();
    const outcome = (receipt) => {
      const { status, reason } = cal.replica.status(receipt.clientSeq);
      return [status, reason];
    };
    assert.deepEqual(outcome(forDee), ["rejected", "forbidden"]);
    assert.deepEqual(outcome(forDeesDay), ["rejected", "forbidden"]);
    assert.equal(outcome(forSelf)[0], "confirmed");
    const deeToken = await login(server.url, "p04");
    const borrowed = { clientId: cal.clientId, ops: availabilityOps("p04", 1) };
    const response = await request(server.url, "/v1/ops", { token: deeToken, body: borrowed });
    assert.equal(response.status, 403);
  });
});

test("concurrent claims for the last slot confirm exactly one", pending(), async () => {
  const sync = await loadSync();
  await withServer(async (server) => {
    await managerWithCloseShift(sync, server);
    const baristas = ["p01", "p02", "p03", "p04", "p05", "p06"];
    const tokens = await loginAll(server.url, baristas);
    const devices = [];
    for (const personId of baristas) {
      devices.push(await httpDevice(sync, server, personId, tokens[personId]));
    }
    for (const device of devices) await device.sync();
    for (const device of devices) {
      const payload = { shiftId: CLOSE_ID, personId: device.personId };
      await device.submit({ type: "claim_shift", payload });
    }
    await Promise.all(devices.map((device) => device.sync()));
    const outcomes = devices.map((device) => device.replica.status(1));
    assert.equal(outcomes.filter((outcome) => outcome.status === "confirmed").length, 1);
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    assert.equal(rejected.length, baristas.length - 1);
    assert.ok(rejected.every((outcome) => outcome.reason === "capacity_full"));
    const state = (await request(server.url, "/v1/state", { token: tokens.p01 })).body;
    assert.equal(state.assignments.filter((a) => a.shiftId === CLOSE_ID).length, 1);
  });
});

test("a resubmitted batch returns the original results", pending(), async () => {
  await withServer(async (server) => {
    const token = await login(server.url, "p03");
    const batch = { clientId: "raw-p03", ops: availabilityOps("p03", 2) };
    const first = await request(server.url, "/v1/ops", { token, body: batch });
    assert.equal(first.status, 200);
    assert.deepEqual(
      first.body.results.map((result) => [result.clientSeq, result.outcome, result.seq]),
      [
        [1, "accepted", 1],
        [2, "accepted", 2],
      ],
    );
    const second = await request(server.url, "/v1/ops", { token, body: batch });
    assert.deepEqual([second.status, second.body], [200, first.body]);
    assert.equal(await head(server, token), 2);
    const changed = availabilityOps("p03", 1);
    changed[0].payload.windows = [];
    const mismatch = await request(server.url, "/v1/ops", {
      token,
      body: { clientId: "raw-p03", ops: changed },
    });
    assert.equal(mismatch.status, 409);
    const gap = { clientId: "raw-p03", ops: [{ ...availabilityOps("p03", 1)[0], clientSeq: 5 }] };
    assert.equal((await request(server.url, "/v1/ops", { token, body: gap })).status, 409);
    assert.equal(await head(server, token), 2);
  });
});

test("pull pages through the log in order", pending(), async () => {
  await withServer(async (server) => {
    const token = await login(server.url, "p03");
    const batch = { clientId: "raw-p03", ops: availabilityOps("p03", 25) };
    assert.equal((await request(server.url, "/v1/ops", { token, body: batch })).status, 200);
    const page = async (after, limit) =>
      (await request(server.url, `/v1/ops?after=${after}&limit=${limit}`, { token })).body;
    const seqs = (body) => body.entries.map((entry) => entry.seq);
    const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    assert.deepEqual(seqs(await page(0, 10)), range(1, 10));
    assert.deepEqual(seqs(await page(10, 10)), range(11, 20));
    assert.deepEqual(seqs(await page(20, 10)), range(21, 25));
    assert.deepEqual(await page(25, 10), { entries: [], head: 25 });
    assert.equal((await page(0, 10)).head, 25);
    const [entry] = (await page(0, 1)).entries;
    const { hlc, ...rest } = entry;
    assert.deepEqual(rest, {
      seq: 1,
      clientId: "raw-p03",
      clientSeq: 1,
      actorId: "p03",
      type: "set_availability",
      payload: batch.ops[0].payload,
    });
    assert.deepEqual(hlc, batch.ops[0].hlc);
    const defaults = await request(server.url, "/v1/ops?after=0", { token });
    assert.deepEqual(seqs(defaults.body), range(1, 25));
    const tooMany = await request(server.url, "/v1/ops?after=0&limit=1001", { token });
    assert.equal(tooMany.status, 400);
  });
});

test("malformed or oversized batches are refused without effect", pending(), async () => {
  await withServer(async (server) => {
    const token = await login(server.url, "p03");
    const [valid] = availabilityOps("p03", 1);
    const { type, ...withoutType } = availabilityOps("p03", 2)[1];
    assert.equal(type, "set_availability");
    const hugePayload = { personId: "p03", date: "x".repeat(1_100_000), windows: [] };
    const huge = wireOp(1, "set_availability", hugePayload);
    const attempts = [
      { body: { clientId: "raw-p03", ops: [valid, withoutType] }, status: 400 },
      { rawBody: "{", status: 400 },
      { body: { clientId: "raw-p03", ops: availabilityOps("p03", 501) }, status: 413 },
      { body: { clientId: "raw-p03", ops: [huge] }, status: 413 },
    ];
    for (const attempt of attempts) {
      const response = await request(server.url, "/v1/ops", { token, ...attempt });
      assert.equal(response.status, attempt.status);
      assert.equal(await head(server, token), 0);
    }
    const accepted = await request(server.url, "/v1/ops", {
      token,
      body: { clientId: "raw-p03", ops: [valid] },
    });
    assert.equal(accepted.status, 200);
    assert.equal(await head(server, token), 1);
  });
});

test("offline histories over HTTP converge without double booking", pending(600_000), async () => {
  const sync = await loadSync();
  for (let index = 0; index < HTTP_HISTORIES; index += 1) {
    const seed = baseSeed() + index;
    await withServer(async (server) => {
      const tokens = await loginAll(server.url, [MANAGER_ID, ...staffIds()]);
      const connect = () => ({
        ledger: httpLedger(server.url, tokens[MANAGER_ID]),
        makeTransport: (personId) => {
          const token = tokens[personId];
          return sync.httpTransport({ baseUrl: server.url, token, fetch: globalThis.fetch });
        },
      });
      const options = { sync, seed, steps: HTTP_STEPS, startMs: Date.now(), connect };
      const { ledger, devices, violations } = await runHistory(options);
      const state = await ledger.state();
      assert.deepEqual(violations, [], `seed ${seed}`);
      assert.deepEqual(hardConstraintViolations(engineOrg(), state), [], `seed ${seed}`);
      assertConverged(devices, state, `HTTP seed ${seed}`);
    });
  }
});

test("acknowledged operations survive a server restart", pending(), async () => {
  const sync = await loadSync();
  const env = serverEnvironment();
  await resetDatabase(env);
  let server = await startServer(env);
  try {
    const manager = await managerWithCloseShift(sync, server);
    await manager.submit({ type: "assign", payload: { shiftId: CLOSE_ID, personId: "p03" } });
    await manager.sync();
    const token = await login(server.url, "p03");
    const batch = { clientId: "raw-p03", ops: availabilityOps("p03", 3) };
    const results = (await request(server.url, "/v1/ops", { token, body: batch })).body;
    const before = normalize({
      state: await httpLedger(server.url, token).state(),
      log: await readWholeLog(httpLedger(server.url, token)),
    });
    await server.stop();
    server = await startServer(env);
    const after = normalize({
      state: await httpLedger(server.url, token).state(),
      log: await readWholeLog(httpLedger(server.url, token)),
    });
    assert.deepEqual(after, before);
    assert.equal(before.state.assignments.length, 1);
    const again = await request(server.url, "/v1/ops", { token, body: batch });
    assert.deepEqual(again.body, results);
  } finally {
    await server.stop();
  }
});

test("the server refuses to start without required configuration", pending(), async () => {
  const env = serverEnvironment();
  await resetDatabase(env);
  assert.equal(await startupOutcome(env), "listening");
  const withoutSecret = { ...env };
  delete withoutSecret.TOKEN_SECRET;
  const withoutDatabase = { ...env };
  delete withoutDatabase.DATABASE_URL;
  const broken = [
    withoutSecret,
    withoutDatabase,
    { ...env, TOKEN_SECRET: "too-short" },
    { ...env, PORT: "not-a-port" },
    { ...env, APP_ENV: "" },
  ];
  for (const candidate of broken) {
    const outcome = await startupOutcome(candidate);
    assert.notEqual(outcome, "listening");
    assert.notEqual(outcome, 0);
  }
});
