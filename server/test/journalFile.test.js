import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileJournal } from "../src/journalFile.js";

function withFile(work) {
  const dir = mkdtempSync(join(tmpdir(), "rota-journal-"));
  try {
    return work(join(dir, "journal.ndjson"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("one commit writes one line and restarts with every event", () => withFile((file) => {
  fileJournal(file).commit([{ bind: ["d1", "p1"] }, { record: [{ clientId: "d1" }, null] }]);
  assert.equal(readFileSync(file, "utf8").split("\n").filter(Boolean).length, 1);
  assert.deepEqual(fileJournal(file).events, [{ bind: ["d1", "p1"] }, { record: [{ clientId: "d1" }, null] }]);
}));

test("a torn last commit is dropped whole and truncated before new writes", () => withFile((file) => {
  fileJournal(file).commit([{ bind: ["d1", "p1"] }]);
  appendFileSync(file, '{"tx":[{"bind":["d2","p2"]},{"rec');
  const reopened = fileJournal(file);
  assert.deepEqual(reopened.events, [{ bind: ["d1", "p1"] }]);
  reopened.commit([{ bind: ["d3", "p3"] }]);
  assert.deepEqual(fileJournal(file).events, [{ bind: ["d1", "p1"] }, { bind: ["d3", "p3"] }]);
}));

test("legacy one-event lines still load", () => withFile((file) => {
  writeFileSync(file, '{"bind":["d1","p1"]}\n');
  assert.deepEqual(fileJournal(file).events, [{ bind: ["d1", "p1"] }]);
}));

test("corruption before the last line refuses to start", () => withFile((file) => {
  writeFileSync(file, 'garbage\n{"tx":[{"bind":["d1","p1"]}]}\n');
  assert.throws(() => fileJournal(file), /corrupt journal line 1/);
}));

test("a process killed after its commit keeps the commit", () => withFile((file) => {
  const script = `import { fileJournal } from ${JSON.stringify(new URL("../src/journalFile.js", import.meta.url).href)};
fileJournal(process.argv[1]).commit([{ bind: ["d1", "p1"] }]); process.kill(process.pid, "SIGKILL");`;
  spawnSync(process.execPath, ["--input-type=module", "-e", script, file]);
  assert.deepEqual(fileJournal(file).events, [{ bind: ["d1", "p1"] }]);
}));
