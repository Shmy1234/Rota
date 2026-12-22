import assert from "node:assert/strict";
import { checkProjection, reconcile, release } from "./check-forms.mjs";
import { failWrite, holdWrites, offline, seedOffers } from "./check-saves.mjs";
import { saved } from "./check-tabs.mjs";

const button = (page, name) => page.getByRole("button", { name });

const removeReturn = { type: "unassign", payload: { personId: "p04", shiftId: "early" } };
const removeOffer = { type: "unassign", payload: { personId: "p03", shiftId: "last" } };

async function setup(context, url, ledger, signIn, change = removeReturn) {
  await seedOffers(ledger, 0);
  const { payload } = (await ledger.read(0, 1)).entries[0];
  const day = payload.start.slice(0, 10);
  const create = (shiftId, date) => ({ type: "create_shift", payload: {
    ...payload, shiftId, start: date + "T06:00:00Z", end: date + "T08:00:00Z",
  } });
  const assign = (shiftId) => ({ type: "assign", payload: { shiftId, personId: "p04" } });
  const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  const ops = [create("early", day), assign("early"), create("next", tomorrow), assign("next")];
  await ledger.submit("m01", "returns", ops.map((op, i) => ({
    ...op, clientSeq: i + 1, observedSeq: 2, hlc: { wallMs: Date.now(), counter: i },
  })));
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await page.goto(url + "/#/mine");
  await button(page, /Offer swap for/).click();
  await page.getByLabel("Offer to").selectOption("p04");
  const counter = page.getByLabel("In return");
  await counter.selectOption("early");
  await ledger.submit("m01", "remove", [{
    ...change,
    clientSeq: 1, observedSeq: 6, hlc: { wallMs: Date.now(), counter: 0 },
  }]);
  return { page, errors, counter, send: button(page, "Send offer") };
}

async function assertBlocked({ page, counter, send }) {
  const dialog = page.getByRole("dialog");
  await dialog.locator("form").evaluate((form) => form.requestSubmit());
  await page.keyboard.press("Enter");
  await page.evaluate(() => navigator.locks.request("rota:client:p03", () => {}));
  assert.deepEqual((await saved(page)).ops, []);
  assert.ok(await send.isDisabled());
  assert.equal(await counter.getAttribute("aria-invalid"), "true");
  const warning = dialog.getByRole("alert");
  assert.match(await warning.innerText(), /choose/i);
  assert.equal(await counter.getAttribute("aria-describedby"), await warning.getAttribute("id"));
  assert.match(await counter.locator("option:checked").innerText(), /choose/i);
}

async function finish(form, ledger, connection, counterShiftId) {
  const { page, counter, send, errors } = form;
  await counter.selectOption(counterShiftId ?? "");
  await failWrite(page);
  await send.press("Enter");
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: /could not save/i }).waitFor();
  assert.equal(await counter.inputValue(), counterShiftId ?? "");
  assert.deepEqual((await saved(page)).ops, []);
  await send.press("Enter");
  await page.waitForSelector(".agenda-list button[aria-haspopup]:focus");
  const { ops, clientId } = await saved(page);
  const { swapId } = ops[0].payload;
  assert.deepEqual(ops[0].payload, { swapId, shiftId: "last", toPersonId: "p04", counterShiftId });
  await reconcile(page, ledger, "propose_swap", 7, "accepted");
  await checkProjection(connection, clientId,
    "SELECT id, from_person_id, shift_id, to_person_id, counter_shift_id FROM rota_swaps",
    { id: swapId, from_person_id: "p03", shift_id: "last", to_person_id: "p04", counter_shift_id: counterShiftId });
  assert.deepEqual(errors, []);
  console.log("One SQL outcome and swap after offline reload", ops[0].payload);
}

export async function replaceReturn([context], url, ledger, signIn, { cluster }) {
  const form = await setup(context, url, ledger, signIn);
  const { page, counter, send } = form;
  await send.focus();
  await context.setOffline(false);
  await counter.locator('[value="early"]').waitFor({ state: "detached" });
  await context.setOffline(true);
  await page.keyboard.press("Enter");
  await assertBlocked(form);
  assert.ok(await counter.evaluate((node) => node === document.activeElement));
  const recipient = page.getByLabel("Offer to");
  await counter.selectOption("next");
  await recipient.selectOption("p05");
  await assertBlocked(form);
  await recipient.focus();
  await recipient.selectOption("");
  assert.ok(await counter.isDisabled());
  await recipient.selectOption("p04");
  assert.ok(await counter.evaluate((node) => node === document.activeElement));
  await assertBlocked(form);
  await finish(form, ledger, cluster.url(replaceReturn.name), "next");
}

async function saveBehindPull({ page, send }) {
  const context = page.context();
  await page.route("**/v1/ops?**", async (route) => {
    const response = await route.fetch();
    await holdWrites(page);
    await route.fulfill({ response });
  }, { times: 1 });
  await context.setOffline(false);
  await page.waitForFunction(() => typeof window.releaseWrite === "function");
  await page.evaluate(async () => {
    const deadline = performance.now() + 15000;
    while (!(await navigator.locks.query()).pending.some((lock) => lock.name === "rota:client:p03")) {
      if (performance.now() >= deadline) throw Error("Sync did not queue its save");
      await new Promise(requestAnimationFrame);
    }
  });
  await context.setOffline(true);
  await send.press("Enter");
  await button(page, /Saving/).waitFor();
  await release(page);
}

export async function delayedReturn([context], url, ledger, signIn, { cluster }) {
  const form = await setup(context, url, ledger, signIn);
  const { page } = form;
  await saveBehindPull(form);
  await button(page, /Saving/).waitFor({ state: "hidden" });
  assert.deepEqual((await saved(page)).ops, []);
  await assertBlocked(form);
  await finish(form, ledger, cluster.url(delayedReturn.name), null);
}

async function checkLostOffer(form, ledger) {
  const { page, errors } = form;
  await page.getByText("No shifts yet").waitFor();
  const replica = await saved(page);
  assert.equal(replica.cursor, 7);
  assert.deepEqual(replica.ops, []);
  assert.equal((await ledger.read(0, 10)).head, 7);
  assert.deepEqual(Object.keys((await ledger.state()).swaps), []);
  const alert = page.getByRole("alert").filter({ hasText: /offered shift/i });
  await alert.waitFor();
  assert.ok(await alert.evaluate((node) => node === document.activeElement));
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.deepEqual(errors, []);
}

export async function lostExchange([context], url, ledger, signIn, { cluster }) {
  const form = await setup(context, url, ledger, signIn, removeOffer);
  const { page } = form;
  await saveBehindPull(form);
  await checkLostOffer(form, ledger);
  await ledger.submit("m01", "restore", [{
    type: "assign", payload: removeOffer.payload,
    clientSeq: 1, observedSeq: 7, hlc: { wallMs: Date.now(), counter: 0 },
  }]);
  await context.setOffline(false);
  const restored = button(page, /Offer swap for/);
  await restored.waitFor();
  assert.equal(await page.getByRole("alert").filter({ hasText: /offered shift/i }).count(), 0);
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.deepEqual((await saved(page)).ops, []);
  await restored.click();
  await context.setOffline(true);
  await page.getByLabel("Offer to").selectOption("p04");
  await form.counter.selectOption("early");
  await form.send.click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const { clientId, ops } = await saved(page);
  assert.equal(ops[0].clientSeq, 1);
  assert.equal(ops[0].observedSeq, 8);
  const { swapId } = await reconcile(page, ledger, "propose_swap", 8, "accepted");
  await checkProjection(cluster.url(lostExchange.name), clientId,
    "SELECT id, from_person_id, shift_id, to_person_id, counter_shift_id FROM rota_swaps",
    { id: swapId, from_person_id: "p03", shift_id: "last", to_person_id: "p04", counter_shift_id: "early" });
  assert.deepEqual(form.errors, []);
  console.log("Restored assignment, one SQL outcome and exchange at head 9", ops[0].payload);
}

export async function lostGiveaway([context], url, ledger, signIn) {
  const form = await setup(context, url, ledger, signIn, { type: "cancel_shift", payload: { shiftId: "last" } });
  await form.counter.selectOption("");
  await saveBehindPull(form);
  await checkLostOffer(form, ledger);
}

export async function lostDraft([context], url, ledger, signIn) {
  const form = await setup(context, url, ledger, signIn, removeOffer);
  await context.setOffline(false);
  await checkLostOffer(form, ledger);
}

export async function unseenRemoval([context], url, ledger, signIn) {
  const form = await setup(context, url, ledger, signIn, removeOffer);
  await form.send.click();
  await form.page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await saved(form.page)).ops[0].observedSeq, 6);
  const { swapId } = await reconcile(form.page, ledger, "propose_swap", 7, "accepted");
  assert.equal((await ledger.state()).swaps[swapId].status, "open");
  assert.deepEqual(form.errors, []);
}
