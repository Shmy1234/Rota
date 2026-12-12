const assert = require("node:assert/strict");
const { chromium } = require(process.env.ROTA_PLAYWRIGHT ?? "playwright");

async function check(context, baseUrl) {
  const page = await context.newPage();
  await page.goto(baseUrl + "/#/demo");
  const step = page.getByRole("button", { name: "Step" });
  const cal = page.getByRole("region", { name: "Cal's phone" });
  const dee = page.getByRole("region", { name: "Dee's phone" });
  await step.click({ timeout: 5000 });
  await cal.getByText("Offline", { exact: true }).waitFor();
  await step.click();
  await cal.getByText("Pending", { exact: true }).waitFor();
  await dee.getByText("Pending", { exact: true }).waitFor();
  assert.equal(await page.getByText("Confirmed by the server.", { exact: true }).count(), 0);
  await step.click();
  await cal.getByText("Confirmed by the server.", { exact: true }).waitFor();
  await dee.getByText("Pending", { exact: true }).waitFor();
  await step.click();
  await dee.getByText("capacity_full", { exact: true }).waitFor();
  await page.getByText("Both phones have the same schedule.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByLabel("Reconnect first").selectOption("p04");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await dee.getByText("Confirmed by the server.", { exact: true }).waitFor();
  await cal.getByText("capacity_full", { exact: true }).waitFor();
  await page.close();
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await check(await browser.newContext(), process.env.ROTA_WEB_URL ?? "http://localhost:5173");
    console.log("Both reconnection orders passed against the running HTTP server.");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
