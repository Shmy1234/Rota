import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const SERVER_PORT = "8787";
const VITE = new URL("../node_modules/vite/bin/vite.js", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const ANSI = /\u001b\[[0-9;]*m/g;

function launch(args, env = {}, cwd = ROOT) {
  return spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "inherit"],
  });
}

function openBrowser(url) {
  const opener = { win32: ["cmd", ["/c", "start", "", url]], darwin: ["open", [url]] }[process.platform];
  const [command, args] = opener ?? ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => undefined).unref();
}

const server = launch(["server/src/main.js"], {
  PORT: SERVER_PORT,
  HOST: "127.0.0.1",
  SEED_DEMO: "1",
  LOG_LEVEL: "warn",
  TOKEN_SECRET: process.env.TOKEN_SECRET ?? "demo-only-secret-change-me-0123456789abcdef",
});
createInterface({ input: server.stdout }).on("line", (line) => console.log(`[server] ${line}`));

const web = launch([VITE, "--host", "127.0.0.1"], {}, `${ROOT}/web`);
let opened = false;
createInterface({ input: web.stdout }).on("line", (raw) => {
  const line = raw.replace(ANSI, "");
  console.log(`[web] ${line}`);
  const url = /Local:\s+(http:\/\/\S+)/.exec(line)?.[1];
  if (url && !opened) {
    opened = true;
    console.log(`\nRota demo ready: ${url}  (two-phone conflict demo: ${url}#/demo)\n`);
    openBrowser(url);
  }
});

const stop = () => {
  server.kill();
  web.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of [server, web]) child.on("exit", (code) => code && stop());
