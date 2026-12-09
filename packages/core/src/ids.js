import { ParseError } from "./errors.js";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseId(value, path) {
  if (typeof value !== "string" || !ID.test(value)) {
    throw new ParseError(path, "must be 1 to 64 characters of letters, digits, _ or -");
  }
  return value;
}

export function parseInstant(value, path) {
  const exists = typeof value === "string" && INSTANT.test(value) && isRealInstant(value);
  if (!exists) throw new ParseError(path, "must be an instant like 2030-01-07T06:30:00Z");
  return value;
}

function isRealInstant(value) {
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value.replace(":00Z", ":00.000Z");
}

export function instantMs(instant) {
  return Date.parse(instant);
}

export function parseDate(value, path) {
  const exists = typeof value === "string" && DATE.test(value) && isRealDate(value);
  if (!exists) throw new ParseError(path, "must be a date like 2030-01-07");
  return value;
}

function isRealDate(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}
