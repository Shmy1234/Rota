import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".venv", ".expo", "artifacts"]);
const LINT_ROOTS = ["packages", "server", "scripts"];
const FORMAT_ROOTS = ["packages", "server", "scripts", "web/src"];
const JS_EXTS = new Set([".js", ".mjs", ".cjs"]);
const FORMAT_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".json"]);

function collect(roots, extensions) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (extensions.has(extname(entry.name))) files.push(full);
    }
  };
  for (const root of roots) {
    if (existsSync(root)) walk(root);
  }
  return files.sort();
}

function runLint() {
  const files = collect(LINT_ROOTS, JS_EXTS);
  const failures = [];
  for (const file of files) {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (result.status !== 0) {
      failures.push(`${file}: ${(result.stderr || result.stdout).trim()}`);
    }
  }
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log(`lint: checked ${files.length} files`);
}

function runFormatCheck() {
  const files = collect(FORMAT_ROOTS, FORMAT_EXTS);
  const failures = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (extname(file) === ".json") {
      try {
        JSON.parse(text);
      } catch (error) {
        failures.push(`${file}: invalid JSON (${error.message})`);
      }
    }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (/[ \t]+$/.test(line)) failures.push(`${file}:${index + 1}: trailing whitespace`);
      if (/^\t/.test(line)) failures.push(`${file}:${index + 1}: leading tab`);
    });
  }
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log(`format:check: checked ${files.length} files`);
}

const mode = process.argv[2];
if (mode === "lint") runLint();
else if (mode === "format") runFormatCheck();
else {
  console.error("usage: node scripts/check-node.js <format|lint>");
  process.exit(2);
}
