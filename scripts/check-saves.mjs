import assert from "node:assert/strict";
import { saved } from "./check-tabs.mjs";

export async function offline(context, url, signIn, name) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url + "/#/schedule");
  await signIn(page, name);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  return { page, errors };
}

export async function failWrite(page) {
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("rota:replica:")) {
        Storage.prototype.setItem = set;
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      return set.call(this, key, value);
    };
  });
}

export async function holdWrites(page) {
  await page.evaluate(() => new Promise((ready) => {
    const { personId } = JSON.parse(localStorage["rota:session"]);
    void navigator.locks.request("rota:client:" + personId, () => new Promise((resolve) => {
      window.releaseWrite = resolve;
      ready();
    }));
  }));
}

export async function localSave([context], url, ledger, signIn) {
  const { page, errors } = await offline(context, url, signIn, "Maya");
  const before = await saved(page, "m01");
  await page.getByRole("button", { name: /New shift/ }).click();
  const dialog = page.getByRole("dialog");
  const create = dialog.getByRole("button", { name: "Create shift", exact: true });
  const capacity = dialog.getByLabel("People needed");
  await capacity.fill("3");
  await failWrite(page);
  await create.click();
  await page.locator(".newshift-bar").locator('[role="alert"], [role="status"]').first().waitFor();
  assert.equal(await dialog.isVisible(), true, "Keep the shift open after a failed save");
  assert.match(await dialog.getByRole("alert").innerText(), /could not save/i);
  assert.equal(await capacity.inputValue(), "3");
  assert.deepEqual(await saved(page, "m01"), before);
  assert.deepEqual(errors, []);
  await holdWrites(page);
  await create.click();
  await page.keyboard.press("Escape");
  assert.ok(await create.isDisabled());
  assert.ok(await capacity.isDisabled());
  await dialog.locator("form").evaluate((form) => form.requestSubmit());
  assert.deepEqual(await saved(page, "m01"), before);
  await page.evaluate(() => window.releaseWrite());
  await page.locator(".newshift-bar [role=status]").filter({ hasText: /saved locally/i }).waitFor();
  await dialog.waitFor({ state: "hidden" });
  await reconcile(page, ledger);
  assert.deepEqual(errors, []);
}

async function reconcile(page, ledger) {
  const queued = await saved(page, "m01");
  assert.deepEqual(queued.ops.map((op) => op.status), ["pending"]);
  assert.ok((await page.reload()).fromServiceWorker());
  await page.locator('.shift[aria-label*="of 3 filled"]').waitFor();
  assert.deepEqual(await saved(page, "m01"), queued);
  assert.equal((await ledger.read(0, 10)).head, 1);
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Sync with server now" }).click();
  await page.locator(".sync-detail").filter({ hasText: /^synced/ }).waitFor();
  assert.deepEqual((await saved(page, "m01")).ops.map((op) => op.status), ["accepted"]);
  const { entries, head } = await ledger.read(0, 10);
  assert.equal(head, 2);
  assert.equal(entries[1].clientId, queued.clientId);
  assert.equal(entries[1].clientSeq, queued.ops[0].clientSeq);
  assert.equal(entries[1].payload.capacity, 3);
}

async function retry(page, button, scope, type) {
  const actor = await page.evaluate(() => JSON.parse(localStorage["rota:session"]).personId);
  const before = await saved(page, actor);
  await failWrite(page);
  await button.click();
  const failure = scope.getByRole("alert").filter({ hasText: /could not save/i });
  await failure.waitFor();
  assert.deepEqual(await saved(page, actor), before);
  await holdWrites(page);
  await button.click();
  assert.ok(await button.isDisabled());
  await page.evaluate(() => window.releaseWrite());
  await page.waitForFunction(({ actor, count }) => {
    const key = "rota:replica:" + localStorage["rota:client:" + actor];
    return JSON.parse(localStorage[key]).ops.length > count;
  }, { actor, count: before.ops.length });
  await failure.waitFor({ state: "hidden" });
  const added = (await saved(page, actor)).ops.slice(before.ops.length);
  assert.deepEqual(added.map((op) => op.type), [type]);
  return added[0].payload;
}

export async function managerEdits([context], url, ledger, signIn) {
  const { page, errors } = await offline(context, url, signIn, "Maya");
  const card = page.locator(".shift");
  const picker = card.getByRole("combobox");
  await picker.selectOption("p03");
  const assign = card.getByRole("button", { name: "Assign", exact: true });
  const payload = await retry(page, assign, card, "assign");
  assert.equal(payload.personId, "p03");
  await card.locator(".ghost").waitFor();
  assert.ok(await assign.isDisabled());
  await context.setOffline(false);
  await page.getByRole("button", { name: "Sync with server now" }).click();
  const remove = card.getByRole("button", { name: /Unassign Cal/ });
  await remove.waitFor();
  await context.setOffline(true);
  await retry(page, remove, card, "unassign");
  await card.getByRole("button", { name: /Cancel shift/ }).click();
  await retry(page, card.getByRole("button", { name: /Confirm cancel/ }), card, "cancel_shift");
  await page.goto(url + "/#/availability");
  const row = page.locator(".avail").first();
  await row.getByRole("checkbox").check();
  await row.locator("input[type=time]").first().fill("07:30");
  const hours = await retry(page, row.getByRole("button", { name: "Save" }), row, "set_availability");
  assert.match(JSON.stringify(hours.windows), /07:30/);
  assert.deepEqual(errors, []);
}

export async function seedOffers(ledger, count) {
  const submit = (actor, type, payload, clientSeq = 1) => ledger.submit(actor, "setup-" + actor, [{
    clientSeq, hlc: { wallMs: Date.now(), counter: clientSeq }, observedSeq: clientSeq, type, payload,
  }]);
  await submit("m01", "assign", { shiftId: "last", personId: "p03" });
  for (let seq = 1; seq <= count; seq++) {
    await submit("p03", "propose_swap", {
      swapId: "offer" + seq, shiftId: "last", toPersonId: "p04", counterShiftId: null,
    }, seq);
  }
}

export async function incomingSwaps([context], url, ledger, signIn) {
  await seedOffers(ledger, 2);
  const { page, errors } = await offline(context, url, signIn, "Dee");
  await page.goto(url + "/#/swaps");
  for (const [index, name] of ["Accept", "Decline"].entries()) {
    const row = page.locator(".row-card").nth(index);
    const button = row.getByRole("button", { name: new RegExp(name) });
    await retry(page, button, row, name.toLowerCase() + "_swap");
  }
  assert.deepEqual(errors, []);
}

export async function signOutPending([context], url, ledger, signIn) {
  const { page, errors } = await offline(context, url, signIn, "Maya");
  const before = await saved(page, "m01");
  await page.getByRole("button", { name: /New shift/ }).click();
  await holdWrites(page);
  await page.getByRole("button", { name: "Create shift", exact: true }).click();
  await page.goto(url + "/#/swaps");
  await page.locator("#swaps-title").waitFor();
  await page.goto(url + "/#/schedule");
  assert.ok(await page.getByRole("button", { name: /New shift/ }).isDisabled());
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Sign in to Rota" }).waitFor();
  await page.evaluate(() => window.releaseWrite());
  await context.setOffline(false);
  await signIn(page, "Cal");
  assert.deepEqual(await saved(page, "m01"), before);
  assert.deepEqual((await saved(page)).ops, []);
  assert.deepEqual(errors, []);
  assert.equal((await ledger.read(0, 10)).head, 1);
}

export async function staffEdits([context], url, ledger, signIn) {
  await seedOffers(ledger, 1);
  const { page, errors } = await offline(context, url, signIn, "Cal");
  await page.goto(url + "/#/mine");
  const item = page.locator(".agenda-list li");
  const prefer = item.getByRole("button", { name: /Prefer/ });
  const preference = await retry(page, prefer, item, "set_preference");
  assert.equal(preference.preference, "prefer");
  await item.locator('[aria-pressed=true]').waitFor();
  await page.goto(url + "/#/swaps");
  const row = page.locator(".row-card");
  await retry(page, row.getByRole("button", { name: /Withdraw/ }), row, "withdraw_swap");
  assert.deepEqual(errors, []);
}

export async function afterSave([context], url, ledger, signIn) {
  const { page, errors } = await offline(context, url, signIn, "Maya");
  await page.getByRole("button", { name: /New shift/ }).click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    const get = Storage.prototype.getItem;
    Storage.prototype.setItem = function (key, value) {
      set.call(this, key, value);
      if (!key.startsWith("rota:replica:")) return;
      Storage.prototype.setItem = set;
      Storage.prototype.getItem = function (name) {
        if (name !== key) return get.call(this, name);
        Storage.prototype.getItem = get;
        throw new DOMException("Cannot read", "SecurityError");
      };
    };
  });
  await page.getByRole("button", { name: "Create shift", exact: true }).click();
  await page.getByRole("heading", { name: "Cannot open your schedule" }).waitFor();
  const queued = await saved(page, "m01");
  assert.equal(queued.ops.length, 1);
  await page.getByRole("button", { name: "Retry" }).click();
  await page.locator(".workspace").waitFor();
  assert.deepEqual(await saved(page, "m01"), queued);
  assert.deepEqual(errors, []);
}