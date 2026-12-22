import assert from "node:assert/strict";
import { failWrite, holdWrites, offline, seedOffers } from "./check-saves.mjs";
import { saved } from "./check-tabs.mjs";

const button = (page, name) => page.getByRole("button", { name });

async function release(page) {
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

async function reconcile(page, ledger, type, initialHead, verdict) {
  const queued = await saved(page);
  assert.deepEqual(queued.ops.map((op) => op.type), [type]);
  assert.equal(queued.ops[0].status, "pending");
  assert.equal((await ledger.read(0, 10)).head, initialHead);
  assert.ok((await page.reload()).fromServiceWorker());
  await page.getByText("1 pending", { exact: true }).waitFor();
  assert.deepEqual(await saved(page), queued);
  await page.context().setOffline(false);
  await button(page, "Sync with server now").click();
  await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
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

export async function pendingClaim([context], url, ledger, signIn) {
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await retryAcrossRoutes(page, url, false);
  await reconcile(page, ledger, "claim_shift", 1, "confirmed");
  assert.deepEqual((await ledger.state()).assignments, [{ shiftId: "last", personId: "p03" }]);
  assert.deepEqual(errors, []);
}

export async function pendingOffer([context], url, ledger, signIn) {
  await seedOffers(ledger, 0);
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await page.goto(url + "/#/mine");
  await retryAcrossRoutes(page, url, true);
  const { swapId } = await reconcile(page, ledger, "propose_swap", 2, "accepted");
  assert.deepEqual((await ledger.state()).swaps, {
    [swapId]: { fromPersonId: "p03", shiftId: "last", toPersonId: "p04", counterShiftId: null, status: "open" },
  });
  assert.deepEqual(errors, []);
}
