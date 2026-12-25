import { replaceReturn, delayedReturn, lostExchange, lostGiveaway, lostDraft, unseenRemoval } from "./check-returns.mjs";
import { pendingClaim, pendingOffer, independentForms, switchClaimant } from "./check-forms.mjs";
import { afterSave, incomingSwaps, localSave, managerEdits, signOutPending, staffEdits } from "./check-saves.mjs";
import { changedReplica, divergentPull, mappingFailure, pagination, receiptGap } from "./check-continuity.mjs";
import { damagedStorage, reconnect, roster, sessions } from "./check-recovery.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { writeWorker } from "../web/shell.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { preview } from "vite";
import { postgresLedgerStore } from "../server/postgres/src/postgresLedgerStore.js";
import { startCluster } from "../server/postgres/test/cluster.js";
import { handover, interleaving, isolation, recovery } from "./check-tabs.mjs";
import { createLedger } from "@rota/sync";
import fixture from "../server/fixtures/cafe.json" with { type: "json" };
import { buildApp } from "../server/src/app.js";
import { createAuth } from "../server/src/auth.js";
import { readConfig } from "../server/src/config.js";
import { createLoginThrottle } from "../server/src/throttle.js";

const { chromium } = createRequire(import.meta.url)(process.env.ROTA_PLAYWRIGHT ?? "playwright");

async function backend(store, interrupt) {
  const clock = { now: () => Date.now() };
  const config = readConfig({ TOKEN_SECRET: randomBytes(32).toString("hex"), LOG_LEVEL: "silent" });
  const people = fixture.people.map(({ username, password, ...person }) => person);
  const org = { ...fixture.org, people };
  const ledger = createLedger({ org, store, clock });
  const auth = await createAuth({
    people: fixture.people, sessions: store.sessions, secret: config.tokenSecret, clock, throttle: createLoginThrottle(clock),
  });
  const day = new Date(clock.now() + 7 * 86400000).toISOString().slice(0, 10);
  await ledger.submit("m01", "setup", [{
    clientSeq: 1, hlc: { wallMs: clock.now(), counter: 0 }, observedSeq: 0, type: "create_shift",
    payload: { shiftId: "last", role: "barista", capacity: 1, undesirable: true,
      start: day + "T19:00:00Z", end: day + "T22:00:00Z" },
  }]);
  let live = ledger;
  const active = {
    submit: (...args) => live.submit(...args), read: (...args) => live.read(...args), state: () => live.state(),
  };
  const app = buildApp({ config, org, ledger: active, auth });
  let interrupted = !interrupt;
  app.addHook("onSend", async (request, reply, body) => {
    if (request.method === "POST" && request.url === "/v1/ops" && !interrupted) {
      interrupted = true;
      reply.code(503);
      return JSON.stringify({ error: "interrupted" });
    }
    return body;
  });
  return { app, ledger, org, swap(next) { live = next; } };
}

async function signIn(page, name) {
  await page.getByRole("button", { name: new RegExp("Sign in as " + name) }).click();
  await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
}

async function queue(context, url, name) {
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(url + "/#/schedule");
  await signIn(page, name);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await page.getByRole("button", { name: /Claim barista/ }).click();
  await page.getByRole("button", { name: "Confirm claim" }).click();
  await page.locator(".pendingrow").waitFor();
  return page;
}

async function reload(page) {
  const response = await page.reload();
  assert.ok(response.fromServiceWorker());
  await page.locator(".pendingrow").waitFor();
  await page.getByText("1 pending", { exact: true }).waitFor();
  const bypassed = await page.evaluate(async () => {
    const requests = [
      fetch("/v1/org"), fetch("/index.html?private=1"),
      fetch("/index.html", { headers: { authorization: "Bearer fixture" } }),
    ];
    return (await Promise.allSettled(requests)).every((result) => result.status === "rejected");
  });
  assert.ok(bypassed);
}

async function inspect(page) {
  await page.reload();
  await page.locator(".shift .person").waitFor();
  const cdp = await page.context().newCDPSession(page);
  try {
    const manifest = await cdp.send("Page.getAppManifest");
    assert.deepEqual(manifest.errors, []);
    assert.equal(JSON.parse(manifest.data).display, "standalone");
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors, []);
  } finally {
    await cdp.detach();
  }
  const inventory = await page.evaluate(async (passwords) => {
    const { token, refreshToken } = JSON.parse(localStorage["rota:session"]);
    const names = await caches.keys();
    const cache = await caches.open(names[0]);
    const paths = [];
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      if (url.origin !== location.origin || request.headers.has("authorization")) throw Error("Unsafe request");
      const response = await cache.match(request);
      const body = await response.clone().text();
      if ([token, refreshToken, ...passwords].some((secret) => body.includes(secret))) throw Error("Cached secret");
      if (url.pathname.endsWith(".png")) {
        const bitmap = await createImageBitmap(await response.blob());
        if (url.pathname !== "/icon-" + bitmap.width + ".png" || bitmap.width !== bitmap.height) throw Error("Icon size");
      }
      paths.push(url.pathname + url.search);
    }
    return { names, paths };
  }, fixture.people.map((person) => person.password));
  assert.equal(inventory.names.length, 1);
  assert.match(inventory.names[0], /^rota-shell-/);
  assert.deepEqual(inventory.paths.map((path) => path.replace(/index-[\w-]+\./, "index.")).sort(),
    ["/assets/index.css", "/assets/index.js", "/favicon.svg", "/icon-192.png", "/icon-512.png",
      "/index.html", "/manifest.webmanifest"]);
  return inventory.names[0];
}

async function verdict(page, expected) {
  await page.context().setOffline(false);
  await page.getByText("0 pending", { exact: true }).waitFor();
  await page.locator(".shift .person").filter({ hasText: "Cal" }).waitFor();
  const outcome = await page.evaluate(() => {
    const { personId } = JSON.parse(localStorage["rota:session"]);
    const client = localStorage["rota:client:" + personId];
    const { ops } = JSON.parse(localStorage["rota:replica:" + client]);
    return ops.map(({ status, reason }) => reason ?? status);
  });
  assert.deepEqual(outcome, [expected]);
  if (expected === "capacity_full") await page.locator(".rejectedrow").filter({ hasText: expected }).waitFor();
}

async function signOut(page) {
  const sibling = await page.context().newPage();
  await sibling.goto(page.url());
  await sibling.locator(".rejectedrow").waitFor();
  await page.getByRole("button", { name: "Sign out" }).click();
  await sibling.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  await sibling.close();
  await page.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("rota:session") === null), true);
  assert.equal(await page.locator(".workspace").count(), 0);
  await page.context().setOffline(false);
  await page.reload();
  await signIn(page, "Cal");
  assert.equal(await page.locator(".rejectedrow").count(), 0);
}

async function closeForUpdate(page, url) {
  const next = await page.context().newPage();
  const cdp = await page.context().newCDPSession(next);
  const activated = Promise.withResolvers();
  const timer = setTimeout(() => activated.reject(Error("Waiting worker did not activate")), 15000);
  let waiting;
  cdp.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
    for (const version of versions) {
      if (version.scriptURL !== url + "/sw.js") continue;
      if (version.status === "installed") waiting = version.versionId;
      if (version.status === "activated" && version.versionId === waiting) activated.resolve();
    }
  });
  try {
    await cdp.send("ServiceWorker.enable");
    await page.close();
    await activated.promise;
    return next;
  } finally {
    clearTimeout(timer);
    await cdp.detach();
  }
}

async function update(page, url, previous) {
  const directory = new URL("../web/dist/", import.meta.url);
  const index = new URL("index.html", directory);
  const worker = new URL("sw.js", directory);
  const original = await readFile(index, "utf8");
  const script = await readFile(worker, "utf8");
  const context = page.context();
  try {
    await writeFile(index, original.replace("<title>", "<title>Updated "));
    await writeWorker(directory);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting);
    await context.setOffline(true);
    await page.reload();
    assert.doesNotMatch(await page.title(), /^Updated /);
    await page.locator(".shift .person").waitFor();
    const next = await closeForUpdate(page, url);
    next.setDefaultTimeout(12000);
    await next.goto(url + "/#/schedule");
    await next.locator(".shift .person").waitFor();
    assert.match(await next.title(), /^Updated /);
    const versions = await next.evaluate(() => caches.keys());
    assert.equal(versions.length, 1);
    assert.notEqual(versions[0], previous);
  } finally {
    await writeFile(index, original);
    await writeFile(worker, script);
  }
}

async function run(contexts, url, ledger) {
  const cal = await queue(contexts[0], url, "Cal");
  const dee = await queue(contexts[1], url, "Dee");
  assert.equal((await ledger.read(0, 10)).head, 1);
  console.log("Both claims pending with networking disabled");
  for (const page of [cal, dee]) await reload(page);
  console.log("Both pending claims survived offline reload");
  await cal.context().setOffline(false);
  await cal.getByText(/server refused the sync/).waitFor();
  await cal.locator(".pendingrow").waitFor();
  assert.equal((await ledger.read(0, 10)).head, 2);
  await cal.getByRole("button", { name: "Sync with server now" }).click();
  await verdict(cal, "confirmed");
  await verdict(dee, "capacity_full");
  const state = await ledger.state();
  assert.deepEqual(state.assignments, [{ shiftId: "last", personId: "p03" }]);
  assert.equal((await ledger.read(0, 10)).head, 2);
  console.log("Post-commit 503 retried, Cal confirmed, Dee capacity_full, ledger head 2");
  await inspect(dee);
  await signOut(dee);
  const previous = await inspect(cal);
  await update(cal, url, previous);
  console.log("Sign-out isolation, installability, cache inventory and waiting update passed");
}

async function scenario(cluster, check, count) {
  cluster.createDatabase(check.name);
  const store = await postgresLedgerStore({ connectionString: cluster.url(check.name) });
  const contexts = [];
  let server;
  let app;
  try {
    const backendApp = await backend(store, check === run);
    app = backendApp.app;
    const target = await app.listen({ host: "127.0.0.1", port: 0 });
    server = await preview({
      root: "web", configFile: false, preview: { host: "127.0.0.1", port: 0, proxy: { "/v1": target } },
    });
    for (let i = 0; i < count; i++) {
      const context = await chromium.launchPersistentContext("", { channel: "chromium" });
      context.setDefaultTimeout(15000);
      contexts.push(context);
    }
    console.log(check.name, "Chromium", contexts[0].browser().version(), "PostgreSQL");
    await check(contexts, "http://127.0.0.1:" + server.httpServer.address().port, backendApp.ledger, signIn,
      { cluster, backend: backendApp });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server?.close();
    await app?.close();
    await store.close();
  }
}

const cluster = await startCluster();
if (!cluster) throw Error("Set PG_BIN to the PostgreSQL bin directory");
try {
  const returns = [replaceReturn, delayedReturn, lostExchange, lostGiveaway, lostDraft, unseenRemoval];
  const forms = [pendingClaim, pendingOffer, independentForms, switchClaimant];
  const saves = [localSave, managerEdits, staffEdits, incomingSwaps, afterSave, signOutPending];
  const continuity = [divergentPull, mappingFailure, changedReplica, pagination, receiptGap];
  for (const check of [...returns, ...forms, ...saves, ...continuity, reconnect, roster, sessions, damagedStorage, handover, isolation, recovery, interleaving, run]) {
    try {
      await scenario(cluster, check, check === run ? 2 : 1);
    } catch (failure) {
      console.error(check.name, failure);
      process.exitCode = 1;
    }
  }
} finally {
  cluster.stop();
}
