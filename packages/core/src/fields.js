import { ParseError } from "./errors.js";

export function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export function parseObject(value, keys, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ParseError(path, "must be an object");
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) throw new ParseError(`${path}.${key}`, "is required");
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new ParseError(`${path}.${key}`, "is not allowed");
  }
  return value;
}

export function parseArray(value, path) {
  if (!Array.isArray(value)) throw new ParseError(path, "must be an array");
  return value;
}

export function parseBoolean(value, path) {
  if (typeof value !== "boolean") throw new ParseError(path, "must be true or false");
  return value;
}

export function parseInteger(value, range, path) {
  if (!Number.isSafeInteger(value) || value < range.min || value > range.max) {
    throw new ParseError(path, `must be an integer from ${range.min} to ${range.max}`);
  }
  return value;
}

export function parseChoice(value, choices, path) {
  if (!choices.includes(value)) throw new ParseError(path, `must be one of ${choices.join(", ")}`);
  return value;
}

export function parseText(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ParseError(path, "must be a non-empty string");
  }
  return value;
}
