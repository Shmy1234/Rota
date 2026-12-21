import { registerGeneration } from "./generate.js";
import Fastify from "fastify";
import { ParseError } from "@rota/core";
import { DeviceBoundError, IdempotencyMismatchError, SequenceGapError } from "@rota/sync";

const MAX_BATCH = 500;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 1000;
const BODY_LIMIT = 1024 * 1024;
const PUBLIC_PATHS = new Set(["/v1/auth/refresh", "/v1/auth/logout", "/v1/auth/login", "/v1/health", "/v1/org"]);

function trackChunkedBody(request, reply, payload, done) {
  if (request.headers["transfer-encoding"]) {
    let received = 0;
    function count(chunk) {
      received += chunk.length;
      if (received > BODY_LIMIT) {
        request.bodyOverflow = received - BODY_LIMIT;
        payload.off("data", count);
      }
    }
    payload.on("data", count);
    payload.once("close", () => payload.off("data", count));
  }
  done(null, payload);
}

function discardOversize(raw, reply, discarded = 0) {
  const maxDiscard = 2 * BODY_LIMIT;
  const deadline = setTimeout(terminate, 5000);

  function cleanup() {
    clearTimeout(deadline);
    raw.off("data", count);
    raw.off("end", refuse);
    raw.off("close", cleanup);
    raw.off("error", cleanup);
  }

  function refuse() {
    cleanup();
    reply.code(413).send({ error: "too_large" });
  }

  function terminate() {
    reply.header("connection", "close");
    reply.raw.once("finish", () => raw.destroy());
    refuse();
  }

  function count(chunk) {
    discarded += chunk.length;
    if (discarded > maxDiscard) terminate();
  }

  if (discarded > maxDiscard || Number(raw.headers["content-length"]) > maxDiscard) return terminate();
  raw.once("error", cleanup);
  raw.once("close", cleanup);
  raw.once("end", refuse);
  raw.on("data", count);
  raw.resume();
}

function refusal(error) {
  if (error instanceof ParseError) return [400, "invalid_request"];
  if (error instanceof DeviceBoundError) return [403, "device_bound"];
  if (error instanceof SequenceGapError) return [409, "sequence_gap"];
  if (error instanceof IdempotencyMismatchError) return [409, "idempotency_mismatch"];
  if (error.statusCode >= 400 && error.statusCode < 500) return [error.statusCode, "invalid_request"];
  return [500, "internal_error"];
}

function queryInteger(value, fallback, max) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : undefined;
}

export function buildApp({ config, org, ledger, auth, loggerStream }) {
  const app = Fastify({
    bodyLimit: BODY_LIMIT,
    logger: { level: config.logLevel, ...(loggerStream ? { stream: loggerStream } : {}) },
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("access-control-allow-origin", config.webOrigin);
    reply.header("access-control-allow-headers", "authorization, content-type");
    reply.header("access-control-allow-methods", "GET, POST, OPTIONS");
    reply.header("vary", "origin");
    if (request.method === "OPTIONS") return reply.code(204).send();
    const path = request.url.split("?")[0];
    if (PUBLIC_PATHS.has(path)) return undefined;
    const session = auth.authenticate(request.headers.authorization);
    if (!session) return reply.code(401).send({ error: "unauthorized" });
    request.session = session;
    return undefined;
  });

  app.addHook("preParsing", trackChunkedBody);

  app.setErrorHandler((error, request, reply) => {
    if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") return discardOversize(request.raw, reply, request.bodyOverflow);
    const [status, code] = refusal(error);
    if (status === 500) request.log.error({ err: { name: error.name } }, "unhandled error");
    reply.code(status).send({ error: code });
  });

  app.get("/v1/health", async () => ({ status: "ok" }));
  app.get("/v1/org", async () => ({ org }));
  app.get("/v1/state", async () => ledger.state());

  app.post("/v1/auth/refresh", async (request, reply) => {
    const session = await auth.refresh(request.body?.refreshToken);
    if (!session) return reply.code(401).send({ error: "invalid_refresh" });
    const { status, ...body } = session;
    return reply.header("cache-control", "no-store").send(body);
  });

  app.post("/v1/auth/logout", async (request, reply) => {
    await auth.logout(request.body?.refreshToken);
    return reply.code(204).send();
  });

  app.post("/v1/auth/login", async (request, reply) => {
    const { username, password } = request.body ?? {};
    if (typeof username !== "string" || typeof password !== "string") {
      return reply.code(400).send({ error: "invalid_request" });
    }
    const { status, error, ...body } = await auth.login(username, password);
    return reply.header("cache-control", "no-store").code(status).send(error ? { error } : body);
  });

  app.get("/v1/ops", async (request, reply) => {
    const after = queryInteger(request.query.after, 0, Number.MAX_SAFE_INTEGER);
    const limit = queryInteger(request.query.limit, DEFAULT_LIMIT, MAX_LIMIT);
    if (after === undefined || limit === undefined || limit < 1) {
      return reply.code(400).send({ error: "invalid_request" });
    }
    return ledger.read(after, limit);
  });

  app.post("/v1/ops", async (request, reply) => {
    const { clientId, ops } = request.body ?? {};
    if (Array.isArray(ops) && ops.length > MAX_BATCH) {
      return reply.code(413).send({ error: "too_large" });
    }
    const results = await ledger.submit(request.session.personId, clientId, ops);
    return { results };
  });

  registerGeneration(app, org, ledger, config);
  return app;
}
