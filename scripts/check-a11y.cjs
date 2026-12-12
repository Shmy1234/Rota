const { chromium } = require(process.env.ROTA_PLAYWRIGHT ?? "playwright");
const axeSource = require("node:fs").readFileSync(require.resolve(process.env.ROTA_AXE ?? "axe-core"), "utf8");

const baseUrl = process.env.ROTA_WEB_URL ?? "http://localhost:5173";
const widths = [1440, 375];
const themes = ["dark", "light"];
const views = [
  { name: "login", account: undefined, hash: "#/schedule" },
  { name: "manager schedule", account: "Maya", hash: "#/schedule" },
  { name: "staff schedule", account: "Cal", hash: "#/schedule" },
  { name: "my shifts", account: "Cal", hash: "#/mine" },
  { name: "swaps", account: "Cal", hash: "#/swaps" },
  { name: "availability", account: "Cal", hash: "#/availability" },
  { name: "demo", account: undefined, hash: "#/demo" },
];

async function signIn(page, account) {
  await page.goto(baseUrl + "/#/schedule");
  await page.getByRole("button", { name: new RegExp("^Sign in as " + account) }).click();
  await page.getByRole("navigation").first().waitFor();
}

async function audit(page) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(() =>
    window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  return { violations: result.violations.map((item) => item.id + " x" + item.nodes.length), overflow };
}

async function check(browser, view, width, theme) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await context.addInitScript((value) => localStorage.setItem("rota:theme", value), theme);
  const page = await context.newPage();
  if (view.account) await signIn(page, view.account);
  await page.goto(baseUrl + "/" + view.hash);
  await page.locator("#main-content").waitFor();
  if (view.name === "demo") await page.getByRole("button", { name: "Step" }).waitFor();
  await page.waitForTimeout(400);
  const outcome = await audit(page);
  await context.close();
  return { view: view.name, width, theme, ...outcome };
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  const results = [];
  try {
    for (const view of views) for (const width of widths) for (const theme of themes) {
      results.push(await check(browser, view, width, theme));
    }
  } finally {
    await browser.close();
  }
  const failing = results.filter((item) => item.violations.length > 0 || item.overflow > 0);
  for (const item of failing) console.log(JSON.stringify(item));
  console.log(results.length + " checks, " + failing.length + " with axe violations or horizontal overflow");
  if (failing.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
