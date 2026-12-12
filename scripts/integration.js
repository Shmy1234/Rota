import { FIXTURE_PATH } from "../acceptance/support/fixture.js";
import { spawnSync } from "node:child_process";
import { startCluster } from "../server/postgres/test/cluster.js";

const cluster = await startCluster();
if (!cluster) throw new Error("Set PG_BIN to the PostgreSQL bin directory");
try {
  cluster.createDatabase("rota_acceptance");
  const url = cluster.url("rota_acceptance");
  const env = {
    ...process.env, ACCEPTANCE_RUN_PENDING: "1", TEST_DATABASE_URL: url,
    LEDGER_STORE: "postgres", FIXTURE_PATH,
    OPENBLAS_NUM_THREADS: "1", OMP_NUM_THREADS: "1",
  };
  const result = spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...process.argv.slice(2)],
    { env, stdio: "inherit" });
  process.exitCode = result.status ?? 1;
} finally {
  cluster.stop();
}
