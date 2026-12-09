import { instant, shiftOperation, staffIds, TEMPLATES, WEEK_DATES } from "./fixture.js";
import { pickOrNull } from "./random.js";

const WINDOW_PATTERNS = [
  [],
  [["06:00", "14:00"]],
  [["12:00", "22:00"]],
  [
    ["06:00", "10:00"],
    ["13:00", "22:00"],
  ],
  [["06:00", "22:00"]],
];

const STAFF_MIX = [
  ["availability", 25],
  ["preference", 15],
  ["claim", 30],
  ["propose", 10],
  ["respond", 15],
  ["withdraw", 5],
];
const STAFF_NON_EXCLUSIVE_MIX = [
  ["availability", 50],
  ["preference", 35],
  ["propose", 15],
];
const MANAGER_MIX = [
  ["create", 20],
  ["assign", 40],
  ["unassign", 20],
  ["cancel", 5],
  ["availability", 15],
];
const MANAGER_NON_EXCLUSIVE_MIX = [
  ["create", 60],
  ["availability", 40],
];

export function staffOperation(context) {
  const mix = context.exclusive ? STAFF_MIX : STAFF_NON_EXCLUSIVE_MIX;
  return BUILDERS[weighted(context.rng, mix)](context) ?? availability(context);
}

export function managerOperation(context) {
  const mix = context.exclusive ? MANAGER_MIX : MANAGER_NON_EXCLUSIVE_MIX;
  return BUILDERS[weighted(context.rng, mix)](context) ?? create(context);
}

function weighted(rng, mix) {
  const total = mix.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [name, weight] of mix) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return mix.at(-1)[0];
}

function availability(context) {
  const { rng } = context;
  const personId = context.isManager ? rng.pick(staffIds()) : context.personId;
  const date = rng.pick(WEEK_DATES);
  const windows = rng
    .pick(WINDOW_PATTERNS)
    .map(([from, to]) => ({ start: instant(date, from), end: instant(date, to) }));
  return { type: "set_availability", payload: { personId, date, windows } };
}

function preference(context) {
  const shiftId = pickOrNull(context.rng, Object.keys(context.view.local.shifts).sort());
  if (!shiftId) return null;
  const choice = context.rng.pick(["prefer", "avoid", "neutral"]);
  return {
    type: "set_preference",
    payload: { personId: context.personId, shiftId, preference: choice },
  };
}

function claim(context) {
  const shiftId = pickOrNull(context.rng, liveShiftIds(context.view.local));
  if (!shiftId) return null;
  return { type: "claim_shift", payload: { shiftId, personId: context.personId } };
}

function propose(context) {
  const { rng, view, personId } = context;
  const own = shiftsOf(view.local, personId);
  const shiftId = pickOrNull(rng, own.length > 0 ? own : liveShiftIds(view.local));
  if (!shiftId) return null;
  const toPersonId = rng.pick(staffIds().filter((id) => id !== personId));
  const counterShiftId = rng.chance(0.5) ? pickOrNull(rng, shiftsOf(view.local, toPersonId)) : null;
  return {
    type: "propose_swap",
    payload: { swapId: context.newId("w"), shiftId, toPersonId, counterShiftId },
  };
}

function respond(context) {
  const addressedToMe = (swap) => swap.toPersonId === context.personId;
  const swapId = pickOrNull(context.rng, openSwapIds(context.view.local, addressedToMe));
  if (!swapId) return null;
  return { type: context.rng.chance(0.7) ? "accept_swap" : "decline_swap", payload: { swapId } };
}

function withdraw(context) {
  const proposedByMe = (swap) => swap.fromPersonId === context.personId;
  const swapId = pickOrNull(context.rng, openSwapIds(context.view.local, proposedByMe));
  return swapId ? { type: "withdraw_swap", payload: { swapId } } : null;
}

function create(context) {
  const date = context.rng.pick(WEEK_DATES);
  return shiftOperation(date, context.rng.pick(TEMPLATES), context.newId("x"));
}

function assign(context) {
  const shiftId = pickOrNull(context.rng, liveShiftIds(context.view.local));
  if (!shiftId) return null;
  return { type: "assign", payload: { shiftId, personId: context.rng.pick(staffIds()) } };
}

function unassign(context) {
  const assignment = pickOrNull(context.rng, context.view.local.assignments);
  if (!assignment) return null;
  const { shiftId, personId } = assignment;
  return { type: "unassign", payload: { shiftId, personId } };
}

function cancel(context) {
  const shiftId = pickOrNull(context.rng, liveShiftIds(context.view.local));
  return shiftId ? { type: "cancel_shift", payload: { shiftId } } : null;
}

const BUILDERS = Object.freeze({
  availability,
  preference,
  claim,
  propose,
  respond,
  withdraw,
  create,
  assign,
  unassign,
  cancel,
});

function liveShiftIds(state) {
  return Object.keys(state.shifts)
    .filter((shiftId) => !state.shifts[shiftId].cancelled)
    .sort();
}

function shiftsOf(state, personId) {
  return state.assignments.filter((a) => a.personId === personId).map((a) => a.shiftId);
}

function openSwapIds(state, belongs) {
  return Object.entries(state.swaps)
    .filter(([, swap]) => swap.status === "open" && belongs(swap))
    .map(([swapId]) => swapId)
    .sort();
}
