import { ParseError } from "./errors.js";
import {
  deepFreeze, parseArray, parseBoolean, parseChoice, parseInteger, parseObject,
} from "./fields.js";
import { instantMs, parseDate, parseId, parseInstant } from "./ids.js";

const MINUTE_MS = 60_000;
const MIN_SHIFT_MINUTES = 30;
const MAX_SHIFT_MINUTES = 12 * 60;
const MAX_WINDOWS = 4;
const PREFERENCES = ["prefer", "avoid", "neutral"];

function parseInterval(raw, path) {
  const start = parseInstant(raw.start, `${path}.start`);
  const end = parseInstant(raw.end, `${path}.end`);
  if (instantMs(end) <= instantMs(start)) throw new ParseError(path, "must end after it starts");
  return { start, end };
}

function parseShiftTimes(raw, path) {
  const interval = parseInterval(raw, path);
  const minutes = (instantMs(interval.end) - instantMs(interval.start)) / MINUTE_MS;
  if (minutes < MIN_SHIFT_MINUTES || minutes > MAX_SHIFT_MINUTES) {
    throw new ParseError(path, "must last from 30 minutes to 12 hours");
  }
  return interval;
}

function parseWindows(value, path) {
  const windows = parseArray(value, path).map((item, index) => {
    const at = `${path}[${index}]`;
    return parseInterval(parseObject(item, ["start", "end"], at), at);
  });
  if (windows.length > MAX_WINDOWS) throw new ParseError(path, "must have at most 4 windows");
  windows.slice(1).forEach((window, index) => {
    if (instantMs(window.start) < instantMs(windows[index].end)) {
      throw new ParseError(path, "must be sorted and must not overlap");
    }
  });
  return windows;
}

function parseAssignment(value, path) {
  const raw = parseObject(value, ["shiftId", "personId"], path);
  return { shiftId: parseId(raw.shiftId, `${path}.shiftId`), personId: parseId(raw.personId, `${path}.personId`) };
}

function parseAssignments(value, path) {
  const assignments = parseArray(value, path).map((item, index) => parseAssignment(item, `${path}[${index}]`));
  const keys = new Set(assignments.map((item) => `${item.shiftId}/${item.personId}`));
  if (keys.size !== assignments.length) throw new ParseError(path, "must not repeat an assignment");
  return assignments;
}

function shiftIdAndPerson(payload, path) {
  const raw = parseObject(payload, ["shiftId", "personId"], path);
  return { shiftId: parseId(raw.shiftId, `${path}.shiftId`), personId: parseId(raw.personId, `${path}.personId`) };
}

function swapIdOnly(payload, path) {
  const raw = parseObject(payload, ["swapId"], path);
  return { swapId: parseId(raw.swapId, `${path}.swapId`) };
}

function createShift(payload, path) {
  const raw = parseObject(payload, ["shiftId", "role", "start", "end", "capacity", "undesirable"], path);
  return {
    shiftId: parseId(raw.shiftId, `${path}.shiftId`),
    role: parseId(raw.role, `${path}.role`),
    ...parseShiftTimes(raw, path),
    capacity: parseInteger(raw.capacity, { min: 1, max: 10 }, `${path}.capacity`),
    undesirable: parseBoolean(raw.undesirable, `${path}.undesirable`),
  };
}

function cancelShift(payload, path) {
  const raw = parseObject(payload, ["shiftId"], path);
  return { shiftId: parseId(raw.shiftId, `${path}.shiftId`) };
}

function setAvailability(payload, path) {
  const raw = parseObject(payload, ["personId", "date", "windows"], path);
  return {
    personId: parseId(raw.personId, `${path}.personId`),
    date: parseDate(raw.date, `${path}.date`),
    windows: parseWindows(raw.windows, `${path}.windows`),
  };
}

function setPreference(payload, path) {
  const raw = parseObject(payload, ["personId", "shiftId", "preference"], path);
  return {
    personId: parseId(raw.personId, `${path}.personId`),
    shiftId: parseId(raw.shiftId, `${path}.shiftId`),
    preference: parseChoice(raw.preference, PREFERENCES, `${path}.preference`),
  };
}

function proposeSwap(payload, path) {
  const keys = ["swapId", "shiftId", "toPersonId", "counterShiftId"];
  const raw = parseObject(payload, keys, path);
  const counter = raw.counterShiftId === null ? null : parseId(raw.counterShiftId, `${path}.counterShiftId`);
  return {
    swapId: parseId(raw.swapId, `${path}.swapId`),
    shiftId: parseId(raw.shiftId, `${path}.shiftId`),
    toPersonId: parseId(raw.toPersonId, `${path}.toPersonId`),
    counterShiftId: counter,
  };
}

function publishAssignments(payload, path) {
  const raw = parseObject(payload, ["assignments"], path);
  return { assignments: parseAssignments(raw.assignments, `${path}.assignments`) };
}

const DEFINITIONS = {
  create_shift: { exclusive: false, parse: createShift },
  set_availability: { exclusive: false, parse: setAvailability },
  set_preference: { exclusive: false, parse: setPreference },
  propose_swap: { exclusive: false, parse: proposeSwap },
  cancel_shift: { exclusive: true, parse: cancelShift },
  claim_shift: { exclusive: true, parse: shiftIdAndPerson },
  assign: { exclusive: true, parse: shiftIdAndPerson },
  unassign: { exclusive: true, parse: shiftIdAndPerson },
  accept_swap: { exclusive: true, parse: swapIdOnly },
  decline_swap: { exclusive: true, parse: swapIdOnly },
  withdraw_swap: { exclusive: true, parse: swapIdOnly },
  publish_assignments: { exclusive: true, parse: publishAssignments },
};

export const OPERATION_TYPES = Object.freeze(Object.keys(DEFINITIONS));

export function isExclusive(type) {
  return DEFINITIONS[type]?.exclusive === true;
}

export function parseOperation(value, path) {
  const raw = parseObject(value, ["type", "payload"], path);
  if (!Object.hasOwn(DEFINITIONS, raw.type)) throw new ParseError(`${path}.type`, "is not a known operation");
  const payload = DEFINITIONS[raw.type].parse(raw.payload, `${path}.payload`);
  return deepFreeze({ type: raw.type, payload });
}
