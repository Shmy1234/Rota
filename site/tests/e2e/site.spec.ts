import { mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const shots = join(process.cwd(), "docs", "screenshots");
mkdirSync(shots, { recursive: true });

async function checkAxe(page: Page, route: string) {
  const result = await new AxeBuilder({ page }).analyze();
  const severe = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(severe, `axe violations on ${route}: ${severe.map((v) => v.id).join(", ")}`).toEqual([]);
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem("rota-theme", t);
  }, theme);
  await page.waitForTimeout(250);
}

test("public pages render cleanly, pass axe and capture home screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const route of ["/", "/privacy", "/terms", "/ai", "/sign-in", "/sign-up"]) {
    await page.goto(route, { waitUntil: "networkidle" });
    await expect(page.locator("main")).toBeVisible();
    await checkAxe(page, route);
  }

  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Two offline phones");
  await setTheme(page, "light");
  await page.screenshot({ path: join(shots, "home-light-desktop.png"), fullPage: true });
  await setTheme(page, "dark");
  await checkAxe(page, "/ (dark)");
  await page.screenshot({ path: join(shots, "home-dark-desktop.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await setTheme(page, "light");
  await page.screenshot({ path: join(shots, "home-light-phone.png"), fullPage: true });
  await setTheme(page, "dark");
  await page.screenshot({ path: join(shots, "home-dark-phone.png"), fullPage: true });
});

test("guest demo navigates every feature page, passes axe and captures app screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL("**/app", { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await setTheme(page, "light");
  await page.screenshot({ path: join(shots, "app-light-desktop.png"), fullPage: true });
  await setTheme(page, "dark");
  await checkAxe(page, "/app (dark)");
  await page.screenshot({ path: join(shots, "app-dark-desktop.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await setTheme(page, "light");
  await page.screenshot({ path: join(shots, "app-light-phone.png"), fullPage: true });
  await setTheme(page, "dark");
  await page.screenshot({ path: join(shots, "app-dark-phone.png"), fullPage: true });

  await page.setViewportSize({ width: 1280, height: 800 });
  await setTheme(page, "light");
  const routes = [
    "/app",
    "/app/library",
    "/app/schedule",
    "/app/schedule/schedule-30h-daily",
    "/app/shifts",
    "/app/shifts/schedule-30h-daily",
    "/app/availability",
    "/app/availability/schedule-30h-daily",
    "/app/sync",
    "/app/sync/sync-race-2-phones-order-1",
    "/app/ask",
    "/app/settings",
  ];
  for (const route of routes) {
    await page.goto(route, { waitUntil: "networkidle" });
    await expect(page.locator("main")).toBeVisible();
    await checkAxe(page, route);
  }

  await page.goto("/app/ask", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Draft a fair rota for the open slots" }).click();
  await expect(page.getByText(/Answered by the built-in rule|shift/i).first()).toBeVisible({ timeout: 15_000 });
});

test("sign-up creates a writable library and enforces the daily AI cap", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/sign-up", { waitUntil: "networkidle" });
  await page.getByLabel("Name").fill("Taylor");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Passw0rd!2030");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/library", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Getting started" })).toBeVisible();
  await page.getByRole("button", { name: "list" }).click();
  await page.getByRole("button", { name: "grid" }).click();

  await page.goto("/app/ask", { waitUntil: "networkidle" });
  await page.getByLabel("Question").fill("Why would claims be refused?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/built-in rule/i)).toBeVisible({ timeout: 15_000 });

  const url = process.env.DATABASE_URL;
  if (url) {
    const sql = postgres(url, { max: 1, onnotice: () => undefined });
    await sql`update ai_usage set count = 20 where subject like 'user:%'`;
    await sql.end();
    await page.getByLabel("Question").fill("One more after the cap");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText(/resets at midnight UTC/i)).toBeVisible({ timeout: 15_000 });
  }
});
