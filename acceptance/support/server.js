import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { createInterface } from "node:readline";
import { credentials, FIXTURE_PATH } from "./fixture.js";
import { pythonCommand, ROOT, runProcess } from "./processes.js";
import { baseSeed } from "./random.js";

export const TEST_TOKEN_SECRET = "acceptance-only-token-secret-with-48-characters";
const STARTUP_LIMIT_MS = 30_000;
const LISTENING = /Server listening at (https?:\/\/[^\s"]+)/;

export function serverEnvironment(overrides = {}) {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is not set");
  return {
    ...process.env,
    APP_ENV: "test",
    LOG_LEVEL: "info",
    RANDOM_SEED: String(baseSeed()),
    DATABASE_URL: databaseUrl,
    TOKEN_SECRET: TEST_TOKEN_SECRET,
    HOST: "127.0.0.1",
    PORT: "0",
    SOLVER_PYTHON: pythonCommand(),
    ...overrides,
  };
}

export async function resetDatabase(env) {
  const args = ["server/src/cli.js", "reset", "--fixture", FIXTURE_PATH];
  const outcome = await runProcess(process.execPath, args, { env });
  if (outcome.code !== 0) throw new Error(`reset failed (${outcome.code}): ${outcome.stderr}`);
}

export async function startServer(env) {
  const child = spawn(process.execPath, ["server/src/main.js"], { cwd: ROOT, env });
  child.stderr.resume();
  const url = await withDeadline(listeningUrl(child), () => child.kill());
  return { url, stop: () => stopProcess(child) };
}

export async function startupOutcome(env) {
  const child = spawn(process.execPath, ["server/src/main.js"], { cwd: ROOT, env });
  child.stderr.resume();
  try {
    await withDeadline(listeningUrl(child), () => child.kill());
    await stopProcess(child);
    return "listening";
  } catch (error) {
    if (child.exitCode !== null) return child.exitCode;
    throw error;
  }
}

function listeningUrl(child) {
  return new Promise((resolve, reject) => {
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      const match = LISTENING.exec(line);
      if (match) resolve(match[1]);
    });
    child.once("exit", (code) => reject(new Error(`server exited with ${code} before listening`)));
    child.once("error", reject);
  });
}

function withDeadline(promise, onTimeout) {
  let timer;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error("server did not start in time"));
    }, STARTUP_LIMIT_MS);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function stopProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  return exited;
}

export async function withServer(work, overrides = {}) {
  const env = serverEnvironment(overrides);
  await resetDatabase(env);
  const server = await startServer(env);
  try {
    return await work(server, env);
  } finally {
    await server.stop();
  }
}

export async function request(baseUrl, path, options = {}) {
  const headers = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const encoded = options.body === undefined ? undefined : JSON.stringify(options.body);
  const body = options.rawBody ?? encoded;
  if (body !== undefined) headers["content-type"] = "application/json";
  const method = options.method ?? (body === undefined ? "GET" : "POST");
  const response = await fetch(new URL(path, baseUrl), { method, headers, body });
  const text = await response.text();
  const isJson = (response.headers.get("content-type") ?? "").includes("application/json");
  return { status: response.status, body: isJson && text ? JSON.parse(text) : text };
}

export async function login(baseUrl, personId) {
  const response = await request(baseUrl, "/v1/auth/login", { body: credentials(personId) });
  if (response.status !== 200) throw new Error(`login of ${personId} failed: ${response.status}`);
  return response.body.token;
}

export async function loginAll(baseUrl, personIds) {
  const tokens = {};
  for (const personId of personIds) tokens[personId] = await login(baseUrl, personId);
  return tokens;
}

export function httpLedger(baseUrl, token) {
  const read = async (path) => {
    const response = await request(baseUrl, path, { token });
    if (response.status !== 200) throw new Error(`GET ${path} answered ${response.status}`);
    return response.body;
  };
  return Object.freeze({
    state: () => read("/v1/state"),
    read: (afterSeq, limit) => read(`/v1/ops?after=${afterSeq}&limit=${limit}`),
  });
}

export function mintToken(claims, secret = TEST_TOKEN_SECRET) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  const signature = createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

export function decodeToken(token) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

export function wireOp(clientSeq, type, payload, wallMs = Date.now()) {
  return { clientSeq, hlc: { wallMs, counter: 0 }, observedSeq: 0, type, payload };
}
