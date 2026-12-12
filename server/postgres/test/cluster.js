import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const WINDOWS_DEFAULT = "C:/Program Files/PostgreSQL/18/bin";

function binDir() {
  const candidates = [process.env.PG_BIN, WINDOWS_DEFAULT].filter(Boolean);
  return candidates.find((dir) => existsSync(join(dir, process.platform === "win32" ? "initdb.exe" : "initdb")));
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function run(bin, tool, args) {
  const result = spawnSync(join(bin, tool), args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
  if (result.status !== 0) throw new Error(`${tool} failed: ${result.stderr || result.stdout}`);
}

export async function startCluster() {
  const bin = binDir();
  if (!bin) return undefined;
  const dir = mkdtempSync(join(tmpdir(), "rota-pg-"));
  const data = join(dir, "data");
  const port = await freePort();
  run(bin, "initdb", ["-D", data, "-U", "rota", "--auth=trust", "-E", "UTF8", "--no-instructions"]);
  const out = openSync(join(dir, "pg_ctl.txt"), "w");
  const started = spawnSync(join(bin, "pg_ctl"), ["-D", data, "-l", join(dir, "log.txt"), "-w", "-t", "30", "-o",
    `-c listen_addresses=127.0.0.1 -c port=${port}${process.platform === "win32" ? "" : " -k " + dir}`, "start"], { stdio: ["ignore", out, out], timeout: 60_000 });
  closeSync(out);
  if (started.status !== 0) throw new Error(`pg_ctl start failed, see ${dir}`);
  return {
    url: (database) => `postgresql://rota@127.0.0.1:${port}/${database}`,
    createDatabase: (name) => run(bin, "createdb", ["-h", "127.0.0.1", "-p", String(port), "-U", "rota", name]),
    stop() {
      spawnSync(join(bin, "pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"], { stdio: "ignore", timeout: 60_000 });
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
