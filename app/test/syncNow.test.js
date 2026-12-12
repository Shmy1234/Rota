import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "@rota/sync";
import { syncNow } from "../src/syncNow.js";

const NOW = Date.UTC(2030, 0, 1, 12);
const session = { baseUrl: "http://h:1", token: "t", expiresAt: new Date(NOW + 3_600_000).toISOString() };
const companion = (sync) => ({ sync, read: () => ({ pending: [{ id: "a" }, { id: "b" }] }) });

test("a fresh token syncs and reports confirmations", async () => {
  const seen = [];
  const result = await syncNow({ companion: companion(async (transport) => { seen.push(transport); return { confirmed: ["a"] }; }),
    session, nowMs: NOW, transportFor: (token) => ({ token }) });
  assert.deepEqual(result, { status: "Confirmed: 1", needsSignIn: false });
  assert.deepEqual(seen, [{ token: "t" }]);
});

test("an expired token never reaches the network and keeps local changes", async () => {
  const result = await syncNow({ companion: companion(() => assert.fail("synced")),
    session: { ...session, expiresAt: new Date(NOW).toISOString() }, nowMs: NOW, transportFor: () => ({}) });
  assert.deepEqual(result, { status: "Signed out. 2 change(s) stay on this phone until you sign in.", needsSignIn: true });
});

test("a 401 asks for sign-in and a network failure reports offline", async () => {
  const unauthorized = await syncNow({ companion: companion(async () => { throw new HttpError(401, "invalid_token"); }),
    session, nowMs: NOW, transportFor: () => ({}) });
  assert.equal(unauthorized.needsSignIn, true);
  const offline = await syncNow({ companion: companion(async () => { throw new TypeError("Network request failed"); }),
    session, nowMs: NOW, transportFor: () => ({}) });
  assert.deepEqual(offline, { status: "Offline. 2 change(s) wait on this phone.", needsSignIn: false });
});
