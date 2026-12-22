import assert from "node:assert/strict";
import { createLedger } from "@rota/sync";
import { postgresLedgerStore } from "../server/postgres/src/postgresLedgerStore.js";
import { claim, saved, signOut } from "./check-tabs.mjs";

function posts(context) {
  const requests = [];
  context.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/v1/ops")) requests.push(request.postDataJSON());
  });
  return requests;
}

function shift(first, clientSeq, shiftId) {
  return {
    clientSeq, observedSeq: clientSeq - 1, hlc: first.hlc, type: "create_shift",
    payload: { ...first.payload, shiftId, ...(clientSeq === 1 ? {} : {
      start: first.payload.start.replace("T19:", "T02:"), end: first.payload.end.replace("T22:", "T03:"),
    }) },
  };
}

async function stored(page) {
  return page.evaluate(() => localStorage.getItem("rota:replica:" + localStorage["rota:client:p03"]));
}

async function refuseReplacement(page, context, replacement, pushes) {
  const retry = page.getByRole("button", { name: "Retry" });
  const original = await stored(page);
  assert.equal(JSON.parse(original).cursor, 2);
  assert.deepEqual(JSON.parse(original).ops, []);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Sync with server now" }).click();
  await retry.waitFor();
  assert.equal(await stored(page), original);
  await context.setOffline(true);
  await page.reload();
  await page.getByText(/Cannot reach the server/).waitFor();
  await claim(page, /Claim barista 19/);
  const pending = await stored(page);
  assert.deepEqual(JSON.parse(pending).ops.map((op) => op.status), ["pending"]);
  await context.setOffline(false);
  await retry.waitFor();
  assert.equal(await stored(page), pending);
  assert.equal(pushes.length, 0);
  const { head, entries } = await replacement.read(0, 10);
  assert.equal(head, 3);
  assert.deepEqual(entries.map((entry) => entry.payload.shiftId), ["last", "replacement", "third"]);
  assert.deepEqual((await replacement.state()).assignments, []);
  return JSON.parse(pending);
}

export async function divergentPull([context], url, ledger, signIn, { cluster, backend }) {
  cluster.createDatabase("replacement");
  const store = await postgresLedgerStore({ connectionString: cluster.url("replacement") });
  try {
    const replacement = createLedger({ org: backend.org, store, clock: { now: () => Date.now() } });
    const [first] = (await ledger.read(0, 1)).entries;
    await ledger.submit("m01", "setup", [shift(first, 2, "original")]);
    await replacement.submit("m01", "setup", [
      shift(first, 1, "last"), shift(first, 2, "replacement"), shift(first, 3, "third"),
    ]);
    const pushes = posts(context);
    const page = await context.newPage();
    await page.goto(url + "/#/schedule");
    await signIn(page, "Cal");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    backend.swap(replacement);
    const pending = await refuseReplacement(page, context, replacement, pushes);
    backend.swap(ledger);
    await page.getByRole("button", { name: "Retry" }).click();
    await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
    const { head, entries } = await ledger.read(0, 10);
    assert.equal(head, 3);
    assert.equal(entries[1].payload.shiftId, "original");
    assert.equal(entries[2].clientId, pending.clientId);
    assert.equal(entries[2].clientSeq, pending.ops[0].clientSeq);
    assert.equal(pushes.length, 1);
    assert.deepEqual((await ledger.state()).assignments, [{ shiftId: "last", personId: "p03" }]);
    assert.equal((await saved(page)).ops[0].status, "confirmed");
    console.log("Divergent pull and push refused, original claim confirmed once at 3");
  } finally {
    backend.swap(ledger);
    await store.close();
  }
}

export async function pagination([context], url, ledger, signIn) {
  const [first] = (await ledger.read(0, 1)).entries;
  const shifts = Array.from({ length: 500 }, (_, i) => shift(first, i + 2, "page-" + i));
  await ledger.submit("m01", "setup", shifts);
  const pushes = posts(context);
  const page = await context.newPage();
  await page.goto(url + "/#/schedule");
  let before;
  await page.route("**/v1/ops?after=499&limit=501", async (route) => {
    before = await stored(page);
    const response = await route.fetch();
    const json = await response.json();
    assert.deepEqual(json.entries.map((entry) => entry.seq), [500, 501]);
    json.entries[0].payload.shiftId = "fork";
    await route.fulfill({ response, json });
  }, { times: 1 });
  await page.getByRole("button", { name: /Sign in as Cal/ }).click();
  await page.getByRole("button", { name: "Retry" }).waitFor();
  assert.equal(await stored(page), before);
  assert.equal(JSON.parse(before).cursor, 500);
  await page.getByRole("button", { name: "Retry" }).click();
  await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  const { entries, head } = await ledger.read(0, 1000);
  assert.equal(head, 501);
  assert.deepEqual((await saved(page)).entries, entries);
  await signOut(page);
  await signIn(page, "Dee");
  assert.deepEqual((await saved(page, "p04")).entries, entries);
  assert.equal(pushes.length, 0);
  assert.deepEqual((await ledger.state()).assignments, []);
  console.log("500-entry checkpoint survived divergent overlap, both accounts pulled 501 entries");
}

export async function receiptGap([context], url, ledger, signIn) {
  const page = await context.newPage();
  const pushes = posts(context);
  await page.goto(url + "/#/schedule");
  await signIn(page, "Cal");
  await context.setOffline(true);
  await claim(page);
  let receipt;
  await page.route("**/v1/ops?after=0&limit=501", async (route) => {
    receipt = await stored(page);
    const response = await route.fetch();
    const json = await response.json();
    json.entries[0].payload.shiftId = "fork";
    await route.fulfill({ response, json });
  }, { times: 1 });
  await context.setOffline(false);
  const retry = page.getByRole("button", { name: "Retry" });
  await retry.waitFor();
  assert.equal(await stored(page), receipt);
  assert.equal(JSON.parse(receipt).cursor, 1);
  assert.equal(JSON.parse(receipt).ops[0].seq, 2);
  await retry.click();
  await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  assert.equal(pushes.length, 1);
  assert.equal((await saved(page)).cursor, 2);
  assert.deepEqual((await saved(page)).entries, (await ledger.read(0, 10)).entries);
  assert.deepEqual((await ledger.state()).assignments, [{ shiftId: "last", personId: "p03" }]);
  console.log("Receipt survived a divergent post-commit pull without a duplicate POST");
}

async function failMapping(page, change) {
  await page.evaluate((change) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== "rota:client:p03") return set.call(this, key, value);
      Storage.prototype.setItem = set;
      const replica = "rota:replica:" + value;
      window.initial = localStorage.getItem(replica);
      if (change) set.call(this, replica, window.initial + " ");
      throw new DOMException("full", "QuotaExceededError");
    };
  }, change);
  await page.getByRole("button", { name: /Sign in as Cal/ }).click();
  await page.getByRole("button", { name: "Retry" }).waitFor();
  return page.evaluate(() => {
    const initial = JSON.parse(window.initial);
    return {
      initial, raw: window.initial, mapping: localStorage.getItem("rota:client:p03"),
      remaining: localStorage.getItem("rota:replica:" + initial.clientId),
    };
  });
}

export async function mappingFailure([context], url, ledger, signIn) {
  const pushes = posts(context);
  const page = await context.newPage();
  await page.goto(url + "/#/schedule");
  await signIn(page, "Dee");
  const other = await saved(page, "p04");
  await signOut(page);
  const failed = await failMapping(page, false);
  assert.deepEqual(failed.initial.ops, []);
  assert.equal(failed.mapping, null);
  assert.equal(failed.remaining, null);
  const sibling = await context.newPage();
  await Promise.all([sibling.goto(url + "/#/schedule"), page.getByRole("button", { name: "Retry" }).click()]);
  for (const tab of [page, sibling]) await tab.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  const recovered = await saved(page);
  assert.equal(recovered.cursor, 1);
  assert.deepEqual(await saved(sibling), recovered);
  await sibling.close();
  await signOut(page);
  await signIn(page, "Cal");
  assert.deepEqual(await saved(page), recovered);
  assert.deepEqual(await saved(page, "p04"), other);
  assert.equal(pushes.length, 0);
  assert.equal((await ledger.read(0, 10)).head, 1);
  assert.deepEqual((await ledger.state()).assignments, []);
  console.log("One-shot mapping failure recovered across Retry, sibling open and fresh login");
}

export async function changedReplica([context], url, ledger) {
  const page = await context.newPage();
  await page.goto(url + "/#/schedule");
  const failed = await failMapping(page, true);
  assert.equal(failed.remaining, failed.raw + " ");
  await page.getByRole("button", { name: "Retry" }).click();
  await page.getByText(/client mapping/).waitFor();
  assert.equal(await page.evaluate((id) => localStorage.getItem("rota:replica:" + id), failed.initial.clientId),
    failed.remaining);
  assert.equal((await ledger.read(0, 10)).head, 1);
  console.log("Changed replica preserved during rollback and subsequent Retry");
}
