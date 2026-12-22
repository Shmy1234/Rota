import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { failWrite, holdWrites, offline, seedOffers } from "./check-saves.mjs";
import { saved } from "./check-tabs.mjs";

const pg = createRequire(new URL("../server/postgres/package.json", import.meta.url))("pg");
const button = (page, name) => page.getByRole("button", { name });

export async function release(page) {
  await page.evaluate(async () => {
    window.releaseWrite();
    await navigator.locks.request("rota:client:p03", () => {});
  });
}

async function remount(page, url, route) {
  await page.goto(url + "/#/swaps");
  await page.locator("#swaps-title").waitFor();
  await page.goto(url + "/#/" + route);
}

async function retryAcrossRoutes(page, url, offer) {
  const trigger = button(page, offer ? /Offer swap for/ : /Claim barista/);
  const dialog = page.getByRole("dialog");
  const submit = button(dialog, offer ? "Send offer" : "Confirm claim");
  const recipient = dialog.getByLabel("Offer to");
  const open = async () => {
    await trigger.click();
    if (offer) await recipient.selectOption("p04");
  };
  const before = await saved(page);
  await open();
  await failWrite(page);
  await submit.click();
  await dialog.getByRole("alert").filter({ hasText: /could not save/i }).waitFor();
  if (offer) assert.equal(await recipient.inputValue(), "p04");
  assert.deepEqual(await saved(page), before);
  await holdWrites(page);
  await submit.click();
  await page.keyboard.press("Escape");
  assert.ok(await button(dialog, /Saving/).isDisabled());
  assert.ok(await button(dialog, "Cancel").isDisabled());
  await remount(page, url, offer ? "mine" : "available");
  await trigger.waitFor();
  if (await trigger.isEnabled()) {
    await open();
    await submit.click();
  }
  assert.deepEqual(await saved(page), before);
  await release(page);
}

async function reconnect(page) {
  await page.context().setOffline(false);
  await button(page, "Sync with server now").click();
  await page.waitForFunction(() => {
    const { personId } = JSON.parse(localStorage["rota:session"]);
    const client = localStorage["rota:client:" + personId];
    const { ops } = JSON.parse(localStorage["rota:replica:" + client]);
    return ops.length && ops.every(({ status }) => status === "accepted" || status === "confirmed");
  });
}

export async function reconcile(page, ledger, type, initialHead, verdict) {
  const queued = await saved(page);
  assert.deepEqual(queued.ops.map((op) => op.type), [type]);
  assert.equal(queued.ops[0].status, "pending");
  assert.equal((await ledger.read(0, 10)).head, initialHead);
  assert.ok((await page.reload()).fromServiceWorker());
  if (type === "propose_swap") {
    await page.goto(new URL("/#/swaps", page.url()).href);
    await page.locator(".row-card .status-open").waitFor();
    await page.getByText("0 pending", { exact: true }).waitFor();
  } else {
    await page.getByText("1 pending", { exact: true }).waitFor();
  }
  assert.deepEqual(await saved(page), queued);
  await reconnect(page);
  assert.deepEqual((await saved(page)).ops.map((op) => op.status), [verdict]);
  const { entries, head } = await ledger.read(initialHead, 10);
  assert.equal(head, initialHead + 1);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].clientId, queued.clientId);
  assert.equal(entries[0].clientSeq, queued.ops[0].clientSeq);
  assert.equal(entries[0].type, type);
  assert.deepEqual(entries[0].payload, queued.ops[0].payload);
  return entries[0].payload;
}

export async function checkProjection(connectionString, clientId, query, expected) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const outcomes = await client.query("SELECT client_seq FROM rota_outcomes WHERE client_id = $1", [clientId]);
    assert.equal(outcomes.rowCount, 1);
    assert.deepEqual((await client.query(query)).rows, [expected]);
  } finally {
    await client.end();
  }
}

export async function pendingClaim([context], url, ledger, signIn, { cluster }) {
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await retryAcrossRoutes(page, url, false);
  await reconcile(page, ledger, "claim_shift", 1, "confirmed");
  assert.deepEqual((await ledger.state()).assignments, [{ shiftId: "last", personId: "p03" }]);
  await checkProjection(cluster.url(pendingClaim.name), (await saved(page)).clientId,
    "SELECT person_id, shift_id FROM rota_assignments", { person_id: "p03", shift_id: "last" });
  assert.deepEqual(errors, []);
}

export async function pendingOffer([context], url, ledger, signIn, { cluster }) {
  await seedOffers(ledger, 0);
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await page.goto(url + "/#/mine");
  await retryAcrossRoutes(page, url, true);
  const { swapId } = await reconcile(page, ledger, "propose_swap", 2, "accepted");
  await checkProjection(cluster.url(pendingOffer.name), (await saved(page)).clientId,
    "SELECT id, from_person_id, shift_id, to_person_id FROM rota_swaps",
    { id: swapId, from_person_id: "p03", shift_id: "last", to_person_id: "p04" });
  assert.deepEqual((await ledger.state()).swaps, {
    [swapId]: { fromPersonId: "p03", shiftId: "last", toPersonId: "p04", counterShiftId: null, status: "open" },
  });
  assert.deepEqual(errors, []);
}

async function anotherShift(ledger, assigned) {
  const { payload } = (await ledger.read(0, 1)).entries[0];
  const day = payload.start.slice(0, 10);
  const operations = [{ type: "create_shift", payload: {
    ...payload, shiftId: "early", start: day + "T06:00:00Z", end: day + "T08:00:00Z",
  } }];
  if (assigned) operations.push({ type: "assign", payload: { shiftId: "early", personId: "p03" } });
  await ledger.submit("m01", "early-setup", operations.map((operation, index) => ({
    ...operation, clientSeq: index + 1, hlc: { wallMs: Date.now(), counter: index }, observedSeq: 1,
  })));
}

export async function independentForms([context], url, ledger, signIn) {
  await seedOffers(ledger, 0);
  await anotherShift(ledger, true);
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await page.goto(url + "/#/mine");
  const offers = button(page, /Offer swap for/);
  const recipient = page.getByLabel("Offer to");
  await offers.last().click();
  await recipient.selectOption("p04");
  await holdWrites(page);
  await button(page, "Send offer").click();
  await remount(page, url, "mine");
  await offers.first().click();
  await recipient.selectOption("p05");
  await recipient.focus();
  await release(page);
  await page.waitForSelector(".agenda-list li:last-child button[aria-haspopup]:enabled");
  assert.equal(await recipient.inputValue(), "p05");
  assert.ok(await recipient.evaluate((node) => node === document.activeElement));
  await button(page, "Send offer").click();
  await page.waitForSelector(".agenda-list button[aria-haspopup]:focus");
  await offers.last().click();
  assert.equal(await recipient.inputValue(), "");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual((await saved(page)).ops.map(({ payload }) => [payload.shiftId, payload.toPersonId]),
    [["last", "p04"], ["early", "p05"]]);
  await reconnect(page);
  assert.equal((await ledger.read(0, 10)).head, 6);
  assert.equal(Object.keys((await ledger.state()).swaps).length, 2);
  assert.deepEqual(errors, []);
}

export async function switchClaimant([context], url, ledger, signIn) {
  await anotherShift(ledger, false);
  const { page, errors } = await offline(context, url, signIn, "Cal");
  const before = await saved(page);
  const claims = button(page, /Claim barista/);
  await claims.last().click();
  await holdWrites(page);
  await button(page, "Confirm claim").click();
  await remount(page, url, "schedule");
  assert.ok(await claims.last().isDisabled());
  assert.ok(await claims.first().isEnabled());
  await button(page, "Sign out").click();
  await context.setOffline(false);
  await signIn(page, "Dee");
  await context.setOffline(true);
  await claims.last().click();
  await release(page);
  assert.deepEqual(await saved(page), before);
  assert.deepEqual((await saved(page, "p04")).ops, []);
  assert.equal(await page.getByRole("dialog").getByRole("alert").count(), 0);
  await button(page, "Confirm claim").click();
  await page.waitForSelector(".shift:focus .ghost");
  assert.deepEqual((await saved(page, "p04")).ops.map((op) => op.payload), [{ shiftId: "last", personId: "p04" }]);
  await reconnect(page);
  assert.deepEqual((await ledger.state()).assignments, [{ shiftId: "last", personId: "p04" }]);
  assert.equal((await ledger.read(0, 10)).head, 3);
  assert.deepEqual(errors, []);
}
