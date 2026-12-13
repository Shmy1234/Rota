import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const MAIN_PATH = fileURLToPath(new URL("../src/main.js", import.meta.url));
const VALID_SECRET = "process-test-secret-with-more-than-32-bytes";
const LISTENING = /Server listening at (https?:\/\/[^\s"]+)/;

function baseEnv(overrides = {}) {
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    APP_ENV: "test",
    LOG_LEVEL: "info",
    HOST: "127.0.0.1",
    PORT: "0",
    LEDGER_STORE: "file",
    TOKEN_SECRET: VALID_SECRET,
    ...overrides,
  };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete env[key];
  }
  return env;
}

test("startup diagnostics name each invalid or missing variable and omit its value", () => {
  const cases = [
    { overrides: { TOKEN_SECRET: undefined }, variable: "TOKEN_SECRET" },
    { overrides: { TOKEN_SECRET: "short-secret-value-999" }, variable: "TOKEN_SECRET", leaked: "short-secret-value-999" },
    { overrides: { LOG_LEVEL: "loud-level-999" }, variable: "LOG_LEVEL", leaked: "loud-level-999" },
    { overrides: { PORT: "99999" }, variable: "PORT", leaked: "99999" },
    { overrides: { RANDOM_SEED: "not-a-seed-999" }, variable: "RANDOM_SEED", leaked: "not-a-seed-999" },
    { overrides: { APP_ENV: "" }, variable: "APP_ENV" },
    { overrides: { LEDGER_STORE: "postgres", DATABASE_URL: undefined }, variable: "DATABASE_URL" },
  ];
  for (const item of cases) {
    const result = spawnSync(process.execPath, [MAIN_PATH], {
      env: baseEnv(item.overrides),
      encoding: "utf8",
      timeout: 15_000,
    });
    assert.equal(result.status, 78, `${item.variable} should exit with 78`);
    assert.match(result.stderr, new RegExp(item.variable), `${item.variable} should be named in stderr`);
    if (item.leaked) {
      assert.ok(!result.stderr.includes(item.leaked), `${item.variable} value must not appear in stderr`);
      assert.ok(!result.stdout.includes(item.leaked), `${item.variable} value must not appear in stdout`);
    }
  }
});

test("server answers health, exits on SIGTERM and keeps secrets out of captured logs", async () => {
  const child = spawn(process.execPath, [MAIN_PATH], {
    env: baseEnv(),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("server did not start in time"));
    }, 15_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      const match = LISTENING.exec(stdout);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited early with ${code}: ${stderr}`));
    });
  });

  const health = await fetch(new URL("/v1/health", url));
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });

  const login = await fetch(new URL("/v1/auth/login", url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "cal", password: "demo-cal-2030" }),
  });
  assert.equal(login.status, 200);
  const session = await login.json();

  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
  child.kill("SIGTERM");
  const outcome = await exited;
  if (process.platform === "win32") {
    assert.equal(outcome.signal, "SIGTERM");
  } else {
    assert.equal(outcome.code, 0);
    assert.equal(outcome.signal, null);
  }

  const combined = stdout + stderr;
  assert.ok(stdout.trim().length > 0);
  for (const secret of [VALID_SECRET, "demo-cal-2030", session.token, session.refreshToken, "$argon2"]) {
    assert.ok(!combined.includes(secret), `captured logs must not contain ${secret.slice(0, 12)}`);
  }
});
