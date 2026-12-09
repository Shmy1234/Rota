import { parseInteger, parseObject } from "./fields.js";

export const ZERO_HLC = Object.freeze({ wallMs: 0, counter: 0 });
const MAX_COUNTER = 2 ** 31 - 1;

export function parseHlc(value, path) {
  parseObject(value, ["wallMs", "counter"], path);
  const wallMs = parseInteger(value.wallMs, { min: 0, max: Number.MAX_SAFE_INTEGER }, `${path}.wallMs`);
  const counter = parseInteger(value.counter, { min: 0, max: MAX_COUNTER }, `${path}.counter`);
  return Object.freeze({ wallMs, counter });
}

export function compareHlc(a, b) {
  if (a.wallMs !== b.wallMs) return a.wallMs < b.wallMs ? -1 : 1;
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1;
  return 0;
}

export function tickHlc(last, nowMs) {
  const wallMs = Math.max(last.wallMs, nowMs);
  const counter = wallMs === last.wallMs ? last.counter + 1 : 0;
  return Object.freeze({ wallMs, counter });
}

export function receiveHlc(last, seen, nowMs) {
  const wallMs = Math.max(last.wallMs, seen.wallMs, nowMs);
  const counters = [last, seen].filter((hlc) => hlc.wallMs === wallMs).map((hlc) => hlc.counter);
  const counter = counters.length === 0 ? 0 : Math.max(...counters) + 1;
  return Object.freeze({ wallMs, counter });
}
