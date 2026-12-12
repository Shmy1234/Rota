const LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"];
const MIN_SECRET_BYTES = 32;

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}

function integer(env, name, fallback, { min, max }) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function secret(env) {
  const value = env.TOKEN_SECRET;
  if (value === undefined || Buffer.byteLength(value) < MIN_SECRET_BYTES) {
    throw new ConfigError(`TOKEN_SECRET is required and must be at least ${MIN_SECRET_BYTES} bytes`);
  }
  return value;
}

function level(env) {
  const value = env.LOG_LEVEL ?? "info";
  if (!LEVELS.includes(value)) throw new ConfigError(`LOG_LEVEL must be one of ${LEVELS.join(", ")}`);
  return value;
}

export function readConfig(env) {
  if (env.APP_ENV === "") throw new ConfigError("APP_ENV must be nonempty");
  return Object.freeze({
    appEnv: env.APP_ENV ?? "development",
    logLevel: level(env),
    tokenSecret: secret(env),
    host: env.HOST ?? "127.0.0.1",
    port: integer(env, "PORT", 8787, { min: 0, max: 65535 }),
    randomSeed: integer(env, "RANDOM_SEED", 1234, { min: 0, max: Number.MAX_SAFE_INTEGER }),
    fixturePath: env.FIXTURE_PATH,
    dataFile: env.DATA_FILE || undefined,
    ledgerStore: env.LEDGER_STORE || "file",
    databaseUrl: env.DATABASE_URL || undefined,
    seedDemo: env.SEED_DEMO === "1",
    webOrigin: env.WEB_ORIGIN ?? "http://localhost:5173",
  });
}
