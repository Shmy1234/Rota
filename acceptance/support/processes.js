import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));

export async function runProcess(command, args, options = {}) {
  const child = spawn(command, args, { cwd: ROOT, env: options.env ?? process.env });
  const stdout = collect(child.stdout);
  const stderr = collect(child.stderr);
  const stdinErrors = [];
  child.stdin.on("error", (error) => stdinErrors.push(error));
  child.stdin.end(options.input ?? "");
  const [code] = await once(child, "close");
  return { code, stdout: await stdout, stderr: await stderr, stdinErrors };
}

function collect(stream) {
  const chunks = [];
  stream.on("data", (chunk) => chunks.push(chunk));
  return once(stream, "end").then(() => Buffer.concat(chunks).toString("utf8"));
}

export function pythonCommand() {
  const candidates = [".venv/Scripts/python.exe", ".venv/bin/python"].map((path) =>
    fileURLToPath(new URL(`../../${path}`, import.meta.url)),
  );
  const local = candidates.find((candidate) => existsSync(candidate));
  if (local) return local;
  return process.platform === "win32" ? "python" : "python3";
}
