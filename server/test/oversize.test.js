import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import { json } from "node:stream/consumers";
import { test } from "node:test";
import { buildApp } from "../src/app.js";

async function listen(t) {
  const submit = t.mock.fn(() => []);
  const app = buildApp({
    config: { logLevel: "silent", webOrigin: "*" },
    auth: { authenticate: () => ({ personId: "p03" }) },
    ledger: { submit },
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  function upload(headers = {}) {
    return request(url + "/v1/ops", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
    });
  }
  return { server: app.server, upload, submit };
}

test("an oversized split upload finishes before the 413 response", { timeout: 10000 }, async t => {
  const { server, upload, submit } = await listen(t);
  const body = JSON.stringify({ clientId: "c", ops: [], padding: "x".repeat(1_100_000) });
  const req = upload({ "content-length": body.length });
  let complete;
  server.prependOnceListener("request", (incoming, response) => {
    response.once("finish", () => { complete = incoming.complete; });
    setImmediate(() => req.end(body.slice(1)));
  });
  req.write(body[0]);
  const [response] = await once(req, "response");
  assert.equal(response.statusCode, 413);
  assert.deepEqual(await json(response), { error: "too_large" });
  assert.equal(complete, true);
  assert.equal(submit.mock.callCount(), 0);
});

test("stalled and excessive uploads get a bounded refusal and a closed connection",
  { timeout: 15000 }, async t => {
    const { server, upload, submit } = await listen(t);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    for (const length of [1_100_000, 100_000_000]) {
      const req = upload({ "content-length": length });
      const incoming = once(server, "request");
      const received = once(req, "response");
      req.write("{");
      await incoming;
      if (length === 1_100_000) t.mock.timers.tick(5000);
      const [response] = await received;
      assert.equal(response.statusCode, 413);
      assert.equal(response.headers.connection, "close");
      assert.deepEqual(await json(response), { error: "too_large" });
    }
    assert.equal(submit.mock.callCount(), 0);
  });

test("an aborted oversized upload leaves the server ready for another request",
  { timeout: 10000 }, async t => {
    const { server, upload, submit } = await listen(t);
    const req = upload({ "content-length": 1_100_000 });
    const incoming = once(server, "request");
    req.write("{");
    const [raw] = await incoming;
    const closed = new Promise(resolve => raw.once("close", resolve));
    const aborted = once(req, "error");
    req.destroy(new Error("client cancelled"));
    const [error] = await aborted;
    assert.equal(error.message, "client cancelled");
    await closed;
    assert.equal(submit.mock.callCount(), 0);
    const invalid = upload();
    invalid.end("{");
    const [bad] = await once(invalid, "response");
    assert.equal(bad.statusCode, 400);
    assert.deepEqual(await json(bad), { error: "invalid_request" });
    assert.equal(submit.mock.callCount(), 0);
    const next = upload();
    next.end(JSON.stringify({ clientId: "c", ops: [] }));
    const [response] = await once(next, "response");
    assert.equal(response.statusCode, 200);
    assert.deepEqual(await json(response), { results: [] });
    assert.equal(submit.mock.callCount(), 1);
  });

test("chunked uploads cannot keep streaming beyond the discard budget", { timeout: 10000 }, async t => {
  const { upload, submit } = await listen(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const req = upload();
  req.write(Buffer.alloc(1024 * 1024));
  req.write("x");
  req.write(Buffer.alloc(2 * 1024 * 1024));
  req.write("x");
  const [response] = await once(req, "response");
  assert.equal(response.statusCode, 413);
  assert.equal(response.headers.connection, "close");
  assert.deepEqual(await json(response), { error: "too_large" });
  assert.equal(submit.mock.callCount(), 0);
});

test("a chunk crossing the parser limit counts toward the discard budget", { timeout: 10000 }, async t => {
  const { upload, submit } = await listen(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const req = upload();
  const received = once(req, "response");
  const closed = new Promise(resolve => req.once("close", resolve));
  const first = 1024 * 1024 + 65536;
  if (!req.write(Buffer.alloc(first))) await once(req, "drain");
  req.write(Buffer.alloc(3 * 1024 * 1024 + 1 - first));
  const [response] = await received;
  assert.equal(response.statusCode, 413);
  assert.equal(response.headers.connection, "close");
  assert.deepEqual(await json(response), { error: "too_large" });
  await closed;
  assert.equal(submit.mock.callCount(), 0);
  const next = upload();
  next.end(JSON.stringify({ clientId: "c", ops: [] }));
  const [ok] = await once(next, "response");
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(await json(ok), { results: [] });
  assert.equal(submit.mock.callCount(), 1);
});

test("a chunked upload can finish exactly at the discard budget", { timeout: 10000 }, async t => {
  const { server, upload, submit } = await listen(t);
  let complete;
  server.once("request", (incoming, response) => {
    response.once("finish", () => { complete = incoming.complete; });
  });
  const req = upload();
  const received = once(req, "response");
  for (let i = 0; i < 96; i++) {
    if (!req.write(Buffer.alloc(32768))) await once(req, "drain");
  }
  req.end();
  const [response] = await received;
  assert.equal(response.statusCode, 413);
  assert.equal(complete, true);
  assert.deepEqual(await json(response), { error: "too_large" });
  assert.equal(submit.mock.callCount(), 0);
});
