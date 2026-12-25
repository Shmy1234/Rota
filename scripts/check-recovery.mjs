import assert from "node:assert/strict";
import { claim, saved, signOut } from "./check-tabs.mjs";

function trackPushes(page) {
  const pushes = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/v1/ops")) pushes.push(request.postDataJSON());
  });
  return pushes;
}

async function pending(context, url, signIn) {
  const page = await context.newPage();
  await page.goto(url + "/#/schedule");
  await signIn(page, "Cal");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await claim(page);
  await page.reload();
  await page.locator(".pendingrow").waitFor();
  await page.getByText(/Cannot reach the server/).waitFor();
  return page;
}

export async function reconnect([context], url, ledger, signIn) {
  const page = await pending(context, url, signIn);
  const original = await saved(page);
  const pushes = trackPushes(page);
  const retry = page.getByRole("button", { name: "Retry" });
  await page.route("**/v1/ops?**", (route) => route.fulfill({ json: { entries: [], head: 0 } }));
  await context.setOffline(false);
  await retry.waitFor();
  await page.unroute("**/v1/ops?**");
  assert.deepEqual(await saved(page), original);
  await context.setOffline(true);
  await page.reload();
  await page.locator(".pendingrow").waitFor();
  await page.getByText(/Cannot reach the server/).waitFor();
  await page.route("**/v1/org", (route) => route.fulfill({
    json: { org: { ...original.org, minRestMinutes: original.org.minRestMinutes + 5 } },
  }));
  await context.setOffline(false);
  await page.getByRole("button", { name: "Sync with server now" }).click();
  await retry.waitFor();
  assert.deepEqual(await saved(page), original);
  assert.equal(pushes.length, 0);
  assert.equal((await ledger.read(0, 10)).head, 1);
  await page.unroute("**/v1/org");
  await retry.click();
  await page.locator(".shift .person:not(.ghost)").waitFor();
  assert.equal(pushes.length, 1);
  const { entries, head } = await ledger.read(0, 10);
  assert.equal(head, 2);
  assert.equal(entries[1].clientId, original.clientId);
  assert.equal(entries[1].clientSeq, original.ops[0].clientSeq);
  assert.equal((await saved(page)).ops[0].status, "confirmed");
  console.log("Automatic and manual reconnect refused incompatible servers, original claim confirmed once");
}

function serveRoster(page, org) {
  return page.route("**/v1/org", (route) => route.fulfill({ json: { org } }));
}

export async function roster([context], url, ledger, signIn) {
  const page = await pending(context, url, signIn);
  const original = await saved(page);
  const pushes = trackPushes(page);
  const retry = page.getByRole("button", { name: "Retry" });
  const rename = (name) => ({
    ...original.org,
    people: [
      ...original.org.people.map((person) => person.id === "p03" ? { ...person, name, maxWeeklyMinutes: person.maxWeeklyMinutes + 60 } : person),
      { ...original.org.people.at(-1), id: "p99", name: "Noa" },
    ],
  });
  await serveRoster(page, rename("Cal Reyes"));
  await page.route("**/v1/ops?**", (route) => route.fulfill({ json: { entries: [], head: 0 } }));
  await context.setOffline(false);
  await retry.waitFor();
  assert.deepEqual(await saved(page), original);
  assert.equal(pushes.length, 0);
  await page.unroute("**/v1/ops?**");
  await retry.click();
  await page.locator(".shift .person:not(.ghost)").filter({ hasText: "Cal Reyes" }).waitFor();
  assert.equal(pushes.length, 1);
  const { entries, head } = await ledger.read(0, 10);
  assert.equal(head, 2);
  assert.equal(entries[1].clientId, original.clientId);
  await page.getByText("0 pending", { exact: true }).waitFor();
  await page.unroute("**/v1/org");
  await serveRoster(page, rename("Cal Ortega"));
  await page.getByRole("button", { name: "Sync with server now" }).click();
  await page.locator(".who").filter({ hasText: "Cal Ortega" }).waitFor();
  await page.waitForFunction((key) => localStorage[key].includes("Cal Ortega"), "rota:replica:" + original.clientId);
  assert.deepEqual((await saved(page)).org, rename("Cal Ortega"));
  await context.setOffline(true);
  await page.reload();
  await page.locator(".who").filter({ hasText: "Cal Ortega" }).waitFor();
  assert.equal(await retry.count(), 0);
  assert.equal(pushes.length, 1);
  console.log("Roster changes reached a waiting and an open device, replacement history was refused, claim confirmed once");
}

export async function sessions([context], url, ledger, signIn) {
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  for (const page of tabs) await page.goto(url + "/#/schedule");
  for (const [slow, fast, outFirst] of [[tabs[0], tabs[1], true], [tabs[1], tabs[0], false]]) {
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    const done = Promise.withResolvers();
    await slow.route("**/v1/auth/login", async (route) => {
      const response = await route.fetch();
      started.resolve();
      await release.promise;
      try { await route.fulfill({ response }); } finally { done.resolve(); }
    }, { times: 1 });
    await slow.getByRole("button", { name: /Sign in as Cal/ }).click();
    try {
      await Promise.race([started.promise, new Promise((_, reject) =>
        setTimeout(() => reject(Error("Missing login")), 12000).unref())]);
      await signIn(fast, "Dee");
      await slow.locator(".who").filter({ hasText: "Dee" }).waitFor();
      if (outFirst) {
        await signOut(fast);
        await slow.locator(".login").waitFor();
      }
    } finally {
      release.resolve();
    }
    await done.promise;
    await slow.bringToFront();
    await slow.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (!outFirst) {
      await slow.locator(".who").filter({ hasText: "Dee" }).waitFor();
      assert.equal(await fast.evaluate(() => JSON.parse(localStorage["rota:session"]).personId), "p04");
      await signOut(fast);
    }
    assert.equal(await fast.evaluate(() => localStorage.getItem("rota:session")), null);
    await slow.reload();
    await slow.locator(".login").waitFor();
    assert.equal(await fast.evaluate(() => localStorage.getItem("rota:session")), null);
  }
  assert.equal((await ledger.read(0, 10)).head, 1);
  console.log("Late logins in either tab could not undo sibling sign-out");
}

export async function damagedStorage([context], url, ledger, signIn) {
  const page = await pending(context, url, signIn);
  const original = await saved(page);
  const pushes = trackPushes(page);
  const retry = page.getByRole("button", { name: "Retry" });
  for (const change of [{ status: "confirmed" }, { status: "accepted", seq: 2 }, { status: "rejected", reason: {} }]) {
    await page.evaluate(({ original, change }) => {
      Object.assign(original.ops[0], change);
      localStorage["rota:replica:" + original.clientId] = JSON.stringify(original);
    }, { original, change });
    await page.reload();
    await retry.waitFor();
    assert.equal(await page.locator(".workspace").count(), 0);
  }
  await page.evaluate((data) => {
    localStorage["rota:replica:" + data.clientId] = JSON.stringify(data);
    localStorage.removeItem("rota:client:p03");
  }, original);
  await page.reload();
  await retry.waitFor();
  await context.setOffline(false);
  await retry.click();
  await page.getByText(/client mapping/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("rota:client:p03")), null);
  assert.deepEqual(await page.evaluate((id) => JSON.parse(localStorage["rota:replica:" + id]), original.clientId), original);
  await page.addInitScript(() => {
    const storage = window.localStorage;
    Object.defineProperty(window, "localStorage", { configurable: true, get() {
      throw new DOMException("blocked", "SecurityError");
    } });
    window.enableStorage = () => Object.defineProperty(window, "localStorage", { value: storage });
  });
  await page.reload();
  await page.getByRole("alert").filter({ hasText: /storage/ }).waitFor();
  await page.evaluate(() => window.enableStorage());
  await retry.click();
  await page.getByText(/client mapping/).waitFor();
  assert.equal(pushes.length, 0);
  assert.equal((await ledger.read(0, 10)).head, 1);
  await page.evaluate((id) => { localStorage["rota:client:p03"] = id; }, original.clientId);
  await retry.click();
  await page.locator(".shift .person:not(.ghost)").waitFor();
  assert.equal((await ledger.read(0, 10)).head, 2);
  console.log("Malformed verdicts, missing mapping and blocked storage preserved the original queue");
}
