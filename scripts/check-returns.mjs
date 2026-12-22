import assert from "node:assert/strict";
import { checkProjection, reconcile, release } from "./check-forms.mjs";
import { failWrite, holdWrites, offline, seedOffers } from "./check-saves.mjs";
import { saved } from "./check-tabs.mjs";

const button = (page, name) => page.getByRole("button", { name });

async function setup(context, url, ledger, signIn) {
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
    type: "unassign", payload: { personId: "p04", shiftId: "early" },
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
  await recipient.selectOption("p04");
  await assertBlocked(form);
  await finish(form, ledger, cluster.url(replaceReturn.name), "next");
}

export async function delayedReturn([context], url, ledger, signIn, { cluster }) {
  const form = await setup(context, url, ledger, signIn);
  const { page, send } = form;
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
  await button(page, /Saving/).waitFor({ state: "hidden" });
  assert.deepEqual((await saved(page)).ops, []);
  await assertBlocked(form);
  await finish(form, ledger, cluster.url(delayedReturn.name), null);
}
