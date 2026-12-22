import assert from "node:assert/strict";

export async function saved(page, personId = "p03") {
  return page.evaluate((id) => {
    const client = localStorage["rota:client:" + id];
    return JSON.parse(localStorage["rota:replica:" + client]);
  }, personId);
}

async function loginTabs(context, url, signIn) {
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  for (const tab of tabs) {
    await tab.goto(url + "/#/schedule");
    await tab.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  }
  await signIn(tabs[0], "Cal");
  await tabs[1].locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  assert.equal((await saved(tabs[0])).clientId, (await saved(tabs[1])).clientId);
  return tabs;
}

export async function claim(page, name = /Claim barista/) {
  await page.getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Confirm claim" }).click();
  await page.locator("dialog.action-sheet").waitFor({ state: "hidden" });
  await page.locator(".pendingrow").first().waitFor();
}

async function sync(page) {
  await page.getByRole("button", { name: "Sync with server now" }).click();
  await page.locator('.syncbadge button[aria-label="Sync with server now"]:enabled').waitFor();
}

export async function handover([context], url, ledger, signIn) {
  const [first, sibling] = await loginTabs(context, url, signIn);
  await context.setOffline(true);
  await claim(first);
  const pending = await saved(first);
  assert.deepEqual(pending.ops.map((op) => op.status), ["pending"]);
  await first.close();
  assert.deepEqual(await saved(sibling), pending);
  assert.deepEqual((await ledger.state()).assignments, []);
  await context.setOffline(false);
  await sync(sibling);
  const after = await saved(sibling);
  const { entries, head } = await ledger.read(0, 10);
  const { assignments } = await ledger.state();
  console.log("Sibling handover", { before: pending.ops.length, after: after.ops.map((op) => op.status), head, assignments });
  assert.deepEqual(after.ops.map((op) => op.status), ["confirmed"]);
  assert.equal(after.clientId, pending.clientId);
  assert.equal(head, 2);
  assert.equal(entries[1].clientId, pending.clientId);
  assert.equal(entries[1].clientSeq, pending.ops[0].clientSeq);
  assert.deepEqual(assignments, [{ shiftId: "last", personId: "p03" }]);
  await sibling.reload();
  await sibling.locator(".shift .person").filter({ hasText: "Cal" }).waitFor();
  await sync(sibling);
  assert.equal((await ledger.read(0, 10)).head, 2);
}

export async function signOut(page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("rota:session")), null);
}

export async function isolation([context], url, ledger, signIn) {
  const page = await context.newPage();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.goto(url + "/#/schedule");
  await signIn(page, "Dee");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await claim(page);
  const dee = await saved(page, "p04");
  await signOut(page);
  await context.setOffline(false);
  await signIn(page, "Cal");
  const cal = await saved(page);
  const release = await holdPull(page);
  await page.evaluate(() => { localStorage["rota:client:p03"] = localStorage["rota:client:p04"]; });
  release();
  const retry = page.getByRole("button", { name: "Retry" });
  await retry.waitFor();
  assert.deepEqual(await saved(page, "p04"), dee);
  assert.deepEqual(await page.evaluate((id) => JSON.parse(localStorage["rota:replica:" + id]), cal.clientId), cal);
  await context.setOffline(true);
  await page.reload();
  await retry.waitFor();
  const exit = page.getByRole("button", { name: "Sign out" });
  assert.ok(await exit.isVisible());
  await context.setOffline(false);
  const org = page.waitForResponse("**/v1/org");
  await retry.click();
  await org;
  await page.locator(".workspace, .empty button").first().waitFor();
  console.log("Workspace visible after mismatched Retry", await page.locator(".workspace").isVisible());
  assert.equal(await page.locator(".workspace").count(), 0);
  await retry.waitFor();
  await signOut(page);
  assert.deepEqual(await saved(page, "p04"), dee);
  assert.equal((await ledger.read(0, 10)).head, 1);
}

async function holdPull(page) {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route("**/v1/ops?**", async (route) => {
    const response = await route.fetch();
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
  }, { times: 1 });
  const timer = setTimeout(() => started.reject(Error("Missing intercepted pull")), 15000);
  try {
    await Promise.all([
      started.promise,
      page.getByRole("button", { name: "Sync with server now" }).click(),
    ]);
  } finally {
    clearTimeout(timer);
  }
  return release.resolve;
}

export async function interleaving([context], url, ledger, signIn) {
  const { entries } = await ledger.read(0, 10);
  const day = entries[0].payload.start.slice(0, 10);
  await ledger.submit("m01", "setup", [{
    clientSeq: 2, hlc: { wallMs: Date.now(), counter: 0 }, observedSeq: 1, type: "create_shift",
    payload: { ...entries[0].payload, shiftId: "early", start: day + "T02:00:00Z", end: day + "T05:00:00Z" },
  }]);
  const [first, sibling] = await loginTabs(context, url, signIn);
  await first.getByRole("button", { name: "Simulate offline mode" }).click();
  await sibling.getByRole("button", { name: "Simulate offline mode" }).click();
  const reader = await context.newPage();
  await reader.clock.install();
  await reader.clock.pauseAt(new Date(Date.now() + 1000));
  await reader.goto(first.url());
  await reader.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  const release = await holdPull(reader);
  try {
    await Promise.all([claim(first, /Claim barista 02/), claim(sibling, /Claim barista 19/)]);
  } finally {
    release();
  }
  await reader.locator('.syncbadge button[aria-label="Sync with server now"]:enabled').waitFor();
  assert.equal((await ledger.read(0, 10)).head, 2);
  await reader.close();
  await context.setOffline(true);
  await first.reload();
  await first.getByText("2 pending", { exact: true }).waitFor();
  const pending = await saved(first);
  assert.deepEqual(pending.ops.map((op) => [op.clientSeq, op.status]), [[1, "pending"], [2, "pending"]]);
  assert.deepEqual(pending.ops.map((op) => op.payload.shiftId).sort(), ["early", "last"]);
  await sibling.close();
  await context.setOffline(false);
  await sync(first);
  assert.deepEqual((await saved(first)).ops.map((op) => op.status), ["confirmed", "confirmed"]);
  assert.equal((await ledger.read(0, 10)).head, 4);
  console.log("Two interleaved submissions survived a stale pull, reload and retry");
}

async function damagedReplica(page, damage) {
  await page.evaluate((kind) => {
    const key = "rota:replica:" + localStorage["rota:client:p03"];
    const replica = JSON.parse(localStorage[key]);
    if (kind === "missing") return localStorage.removeItem(key);
    if (kind === "malformed") return localStorage.setItem(key, "{");
    if (kind === "actor") replica.actorId = "p04";
    if (kind === "client") replica.clientId = "wrong";
    if (kind === "org") replica.org.people = replica.org.people.filter((person) => person.id !== "p03");
    if (kind === "ops") replica.ops = [null];
    localStorage[key] = JSON.stringify(replica);
  }, damage);
}

export async function recovery([context], url, ledger, signIn) {
  const page = await context.newPage();
  await page.goto(url + "/#/schedule");
  await signIn(page, "Cal");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const original = await saved(page);
  for (const damage of ["missing", "malformed", "actor", "client", "org", "ops"]) {
    await context.setOffline(true);
    await damagedReplica(page, damage);
    await page.reload();
    await page.getByRole("button", { name: "Retry" }).waitFor();
    assert.equal(await page.locator(".workspace").count(), 0);
    await signOut(page);
    await context.setOffline(false);
    await page.evaluate((data) => {
      localStorage["rota:replica:" + data.clientId] = JSON.stringify(data);
    }, original);
    await page.reload();
    await signIn(page, "Cal");
  }
  assert.equal((await ledger.read(0, 10)).head, 1);
  console.log("Missing, malformed and mismatched replicas offered safe offline sign-out");
}
