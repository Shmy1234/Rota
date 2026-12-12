import { sqliteSessions } from "./sessions.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createLedger, memoryLedgerStore } from "@rota/sync";
import { buildApp } from "./app.js";
import { createAuth } from "./auth.js";
import { ConfigError, readConfig } from "./config.js";
import { fileJournal } from "./journalFile.js";
import { sqliteLedgerStore } from "./sqliteLedgerStore.js";
import { seedDemo } from "./seed.js";
import { createLoginThrottle } from "./throttle.js";

const DEFAULT_FIXTURE = fileURLToPath(new URL("../fixtures/cafe.json", import.meta.url));

async function openStore({ dataFile, ledgerStore, databaseUrl }) {
  if (ledgerStore === "postgres") {
    if (!databaseUrl) throw new ConfigError("LEDGER_STORE=postgres requires DATABASE_URL");
    const { postgresLedgerStore } = await import("../postgres/src/postgresLedgerStore.js");
    return postgresLedgerStore({ connectionString: databaseUrl });
  }
  if (!dataFile) return memoryLedgerStore();
  if (dataFile.endsWith(".sqlite")) return sqliteLedgerStore(dataFile);
  return memoryLedgerStore(fileJournal(dataFile));
}

async function main() {
  const config = readConfig(process.env);
  const fixture = JSON.parse(readFileSync(config.fixturePath ?? DEFAULT_FIXTURE, "utf8"));
  const clock = { now: () => Date.now() };
  const store = await openStore(config);
  const ledger = createLedger({ org: fixture.org && { ...fixture.org, people: fixture.people }, store, clock });
  const org = { ...fixture.org, people: fixture.people.map(({ username, password, ...person }) => person) };
  const file = config.dataFile;
  const local = store.sessions ? undefined : sqliteSessions(
    file && !file.endsWith(".sqlite") ? file + ".sessions.sqlite" : file);
  const auth = await createAuth({
    sessions: store.sessions ?? local.sessions,
    people: fixture.people,
    secret: config.tokenSecret,
    clock,
    throttle: createLoginThrottle(clock),
  });
  if (config.seedDemo && (await ledger.read(0, 1)).head === 0) {
    const seeded = await seedDemo({ ledger, org, clock });
    console.log(JSON.stringify({ msg: "demo seeded", ...seeded }));
  }
  const app = buildApp({ config, org, ledger, auth });
  app.addHook("onClose", async () => {
    local?.close();
    await store.close?.();
  });
  await app.listen({ host: config.host, port: config.port });
  const stop = () => app.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((error) => {
  console.error(error instanceof ConfigError ? `configuration error: ${error.message}` : error);
  process.exit(error instanceof ConfigError ? 78 : 1);
});
