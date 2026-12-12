import { closeSync, existsSync, fstatSync, fsyncSync, ftruncateSync, openSync, readFileSync, truncateSync, writeSync } from "node:fs";

function parseLine(line, index, isLast) {
  try {
    const value = JSON.parse(line);
    return Array.isArray(value.tx) ? value.tx : [value];
  } catch (error) {
    if (isLast) return undefined;
    throw new Error(`corrupt journal line ${index + 1}`, { cause: error });
  }
}

function load(path) {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, "utf8");
  const lines = text.split("\n");
  const events = [];
  let validBytes = 0;
  for (const [index, line] of lines.entries()) {
    const isLast = index === lines.length - 1 || (index === lines.length - 2 && lines.at(-1) === "");
    if (line === "") continue;
    const parsed = parseLine(line, index, isLast && !text.endsWith("\n") || isLast && index === lines.length - 1);
    if (parsed === undefined) break;
    events.push(...parsed);
    validBytes += Buffer.byteLength(line) + 1;
  }
  if (validBytes < Buffer.byteLength(text)) truncateSync(path, validBytes);
  return events;
}

function writeDurably(path, text) {
  const fd = openSync(path, "a");
  const size = fstatSync(fd).size;
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } catch (error) {
    ftruncateSync(fd, size);
    throw error;
  } finally {
    closeSync(fd);
  }
}

export function fileJournal(path) {
  const events = load(path);
  return Object.freeze({
    events,
    commit: (staged) => writeDurably(path, `${JSON.stringify({ tx: staged })}\n`),
  });
}
