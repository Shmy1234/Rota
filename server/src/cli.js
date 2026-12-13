import { createRequire } from "node:module";
import { postgresLedgerStore } from "../postgres/src/postgresLedgerStore.js";

const { DATABASE_URL, TEST_DATABASE_URL, APP_ENV, FIXTURE_PATH } = process.env;
const url = new URL(DATABASE_URL);
if (APP_ENV !== "test" || DATABASE_URL !== TEST_DATABASE_URL || url.hostname !== "127.0.0.1" ||
    url.pathname !== "/rota_acceptance" || process.argv[2] !== "reset" ||
    process.argv[3] !== "--fixture" || process.argv[4] !== FIXTURE_PATH) {
  throw new Error("Reset requires the isolated acceptance database and matching test fixture");
}
const store = await postgresLedgerStore({ connectionString: DATABASE_URL });
await store.close();
const pg = createRequire(new URL("../postgres/package.json", import.meta.url))("pg");
const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query("TRUNCATE rota_clients, rota_log, rota_outcomes, rota_assignments, rota_swaps, rota_shifts");
} finally {
  await client.end();
}
