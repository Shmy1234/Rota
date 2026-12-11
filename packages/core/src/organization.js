import { ParseError } from "./errors.js";
import {
  deepFreeze, parseArray, parseChoice, parseInteger, parseObject, parseText,
} from "./fields.js";
import { parseId } from "./ids.js";

const PERSON_KEYS = ["id", "name", "kind", "roles", "maxWeeklyMinutes"];
const ORG_KEYS = ["timezone", "minRestMinutes", "roles", "people"];
const WEEK_MINUTES = 7 * 24 * 60;

export function parseOrganization(value, path) {
  const raw = pick(value, ORG_KEYS, path);
  const roles = parseUniqueIds(raw.roles, `${path}.roles`);
  const org = {
    timezone: parseTimezone(raw.timezone, `${path}.timezone`),
    minRestMinutes: parseInteger(raw.minRestMinutes, { min: 0, max: WEEK_MINUTES }, `${path}.minRestMinutes`),
    roles,
    people: parsePeople(raw.people, roles, `${path}.people`),
  };
  return deepFreeze(org);
}

function pick(value, keys, path) {
  if (value === null || typeof value !== "object") throw new ParseError(path, "must be an object");
  const picked = Object.fromEntries(keys.filter((key) => key in value).map((key) => [key, value[key]]));
  return parseObject(picked, keys, path);
}

function parseTimezone(value, path) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: parseText(value, path) });
  } catch (error) {
    if (error instanceof ParseError) throw error;
    throw new ParseError(path, "must be a known time zone");
  }
  return value;
}

function parseUniqueIds(value, path) {
  const ids = parseArray(value, path).map((item, index) => parseId(item, `${path}[${index}]`));
  if (ids.length === 0) throw new ParseError(path, "must not be empty");
  if (new Set(ids).size !== ids.length) throw new ParseError(path, "must not repeat a value");
  return ids;
}

function parsePeople(value, orgRoles, path) {
  const people = parseArray(value, path).map((item, index) =>
    parsePerson(item, orgRoles, `${path}[${index}]`),
  );
  if (new Set(people.map((person) => person.id)).size !== people.length) {
    throw new ParseError(path, "must not repeat a person id");
  }
  return people;
}

function parsePerson(value, orgRoles, path) {
  const raw = pick(value, PERSON_KEYS, path);
  const roles = parseArray(raw.roles, `${path}.roles`).map((role, index) =>
    parseChoice(role, orgRoles, `${path}.roles[${index}]`),
  );
  return {
    id: parseId(raw.id, `${path}.id`),
    name: parseText(raw.name, `${path}.name`),
    kind: parseChoice(raw.kind, ["manager", "staff"], `${path}.kind`),
    roles,
    maxWeeklyMinutes: parseInteger(raw.maxWeeklyMinutes, { min: 1, max: WEEK_MINUTES }, `${path}.maxWeeklyMinutes`),
  };
}
