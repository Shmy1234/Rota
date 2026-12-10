import { appendFileSync, existsSync, readFileSync } from "node:fs";

export function fileJournal(path) {
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const events = text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return Object.freeze({
    events,
    append: (event) => appendFileSync(path, `${JSON.stringify(event)}\n`),
  });
}
