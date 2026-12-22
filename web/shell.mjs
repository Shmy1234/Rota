import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const digest = (bytes) => createHash("sha256").update(bytes).digest("base64");

export async function writeWorker(directory) {
  const read = (path) => readFile(new URL("." + path, directory));
  const index = (await read("/index.html")).toString();
  const entries = [...index.matchAll(/(?:src|href)="(\/assets\/index-[\w-]+\.(?:js|css))"/g)];
  if (entries.length !== 2) throw new Error("Expected one entry script and stylesheet");
  const paths = ["/index.html", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png", "/icon-512.png",
    ...entries.map((match) => match[1])];
  const shell = {};
  for (const path of paths) shell[path] = "sha256-" + digest(await read(path));
  const template = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const worker = template.replace("__SHELL__", JSON.stringify(shell));
  await writeFile(new URL("sw.js", directory), worker.replace("__VERSION__", digest(worker)));
}
