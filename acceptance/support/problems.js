import { instant, TEMPLATES } from "./fixture.js";
import { personScheduleFits } from "./invariants.js";
import { createRandom } from "./random.js";

const ROLES = ["barista", "cashier", "opener"];
const MIN_REST_MINUTES = 600;
const DAY_START = "06:00";
const DAY_END = "22:00";

export function shiftOf(date, shiftTemplate, id = `${date}-${shiftTemplate.key}`) {
  return {
    id,
    role: shiftTemplate.role,
    start: instant(date, shiftTemplate.from),
    end: instant(date, shiftTemplate.to),
    capacity: shiftTemplate.capacity,
    undesirable: shiftTemplate.undesirable,
  };
}

export function emptyProblem(overrides = {}) {
  return {
    version: 1,
    seed: 1,
    timeLimitSeconds: 20,
    timezone: "UTC",
    minRestMinutes: MIN_REST_MINUTES,
    people: [],
    shifts: [],
    availability: [],
    preferences: [],
    fixed: [],
    ...overrides,
  };
}

export function fullDay(personId, date) {
  return { personId, start: instant(date, DAY_START), end: instant(date, DAY_END) };
}

export function plantedProblem(seed, { peopleCount, dates, timeLimitSeconds = 20 }) {
  const rng = createRandom(seed);
  const people = Array.from({ length: peopleCount }, (_, index) => randomPerson(rng, index));
  const candidates = dates.flatMap((date) =>
    TEMPLATES.map((shiftTemplate) => shiftOf(date, shiftTemplate)),
  );
  const { shifts, planted } = plant(rng, people, candidates);
  const availability = plantedAvailability(rng, people, { shifts, planted, dates });
  const preferences = randomPreferences(rng, people, shifts);
  const contents = { seed, timeLimitSeconds, people, shifts, availability, preferences };
  const problem = emptyProblem(contents);
  return { problem, planted };
}

function randomPerson(rng, index) {
  const chosen = ROLES.filter(() => rng.chance(0.5));
  return {
    id: `q${String(index + 1).padStart(2, "0")}`,
    roles: chosen.length > 0 ? chosen : [rng.pick(ROLES)],
    maxWeeklyMinutes: rng.pick([900, 1200, 1500]),
  };
}

function plant(rng, people, candidates) {
  const held = new Map(people.map((person) => [person.id, []]));
  const shifts = [];
  const planted = [];
  for (const shift of candidates) {
    const chosen = rng
      .shuffle(people)
      .filter((person) => person.roles.includes(shift.role))
      .filter((person) => fitsWith(person, held.get(person.id), shift))
      .slice(0, shift.capacity);
    if (chosen.length === 0) continue;
    shifts.push({ ...shift, capacity: chosen.length });
    for (const person of chosen) {
      held.get(person.id).push(shift);
      planted.push({ shiftId: shift.id, personId: person.id });
    }
  }
  return { shifts, planted };
}

function fitsWith(person, heldShifts, shift) {
  return personScheduleFits(person, [...heldShifts, shift], MIN_REST_MINUTES);
}

function plantedAvailability(rng, people, plan) {
  const byId = new Map(plan.shifts.map((shift) => [shift.id, shift]));
  const windows = [];
  for (const person of people) {
    const mine = plan.planted
      .filter((assignment) => assignment.personId === person.id)
      .map((assignment) => byId.get(assignment.shiftId));
    for (const date of plan.dates) {
      const onDate = mine.filter((shift) => shift.start.startsWith(date));
      const window = dayWindow(rng, person.id, date, onDate);
      if (window) windows.push(window);
    }
  }
  return windows;
}

function dayWindow(rng, personId, date, shifts) {
  if (shifts.length === 0) return rng.chance(0.5) ? fullDay(personId, date) : null;
  const earliest = shifts.map((shift) => shift.start).sort()[0];
  const latest = shifts.map((shift) => shift.end).sort().at(-1);
  return {
    personId,
    start: rng.chance(0.5) ? instant(date, DAY_START) : earliest,
    end: rng.chance(0.5) ? instant(date, DAY_END) : latest,
  };
}

function randomPreferences(rng, people, shifts) {
  const chosen = new Map();
  for (const person of people) {
    for (let count = rng.int(0, 2); count > 0; count -= 1) {
      const shift = rng.pick(shifts);
      const preference = rng.pick(["prefer", "avoid"]);
      const entry = { personId: person.id, shiftId: shift.id, preference };
      chosen.set(`${person.id}/${shift.id}`, entry);
    }
  }
  return [...chosen.values()];
}
