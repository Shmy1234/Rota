
const TEMPLATES = [
  { key: "open", role: "opener", from: "06:00", to: "10:00", capacity: 1, undesirable: false },
  { key: "bar-am", role: "barista", from: "07:00", to: "13:00", capacity: 2, undesirable: false },
  { key: "bar-pm", role: "barista", from: "13:00", to: "19:00", capacity: 2, undesirable: false },
  { key: "cash-am", role: "cashier", from: "08:00", to: "14:00", capacity: 1, undesirable: false },
  { key: "cash-pm", role: "cashier", from: "14:00", to: "20:00", capacity: 1, undesirable: false },
  { key: "close", role: "barista", from: "19:00", to: "22:00", capacity: 1, undesirable: true },
];
const LEFT_OPEN = new Set(["close", "bar-pm"]);
const DAY_MS = 86_400_000;
const MANAGER = "m01";

export function nextMonday(nowMs) {
  const start = new Date(nowMs);
  start.setUTCHours(0, 0, 0, 0);
  const offset = (8 - start.getUTCDay()) % 7 || 7;
  return start.getTime() + offset * DAY_MS;
}

const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10);

export function demoShifts(mondayMs) {
  return Array.from({ length: 7 }, (_, day) => dateOf(mondayMs + day * DAY_MS)).flatMap((date) =>
    TEMPLATES.map((template) => ({
      shiftId: `${date}-${template.key}`,
      key: template.key,
      role: template.role,
      start: `${date}T${template.from}:00Z`,
      end: `${date}T${template.to}:00Z`,
      capacity: template.capacity,
      undesirable: template.undesirable,
    })),
  );
}

function wire(clientSeq, nowMs, type, payload) {
  return { clientSeq, hlc: { wallMs: nowMs, counter: clientSeq }, observedSeq: 0, type, payload };
}

const minutes = (shift) => (Date.parse(shift.end) - Date.parse(shift.start)) / 60_000;

function fits(held, shift, person, restMs) {
  const total = held.reduce((sum, item) => sum + minutes(item), minutes(shift));
  if (total > person.maxWeeklyMinutes) return false;
  return held.every(
    (item) =>
      Date.parse(shift.start) >= Date.parse(item.end) + restMs ||
      Date.parse(item.start) >= Date.parse(shift.end) + restMs,
  );
}

function placements(shifts, org) {
  const restMs = org.minRestMinutes * 60_000;
  const holdings = new Map(org.people.map((person) => [person.id, []]));
  const result = [];
  for (const shift of shifts.filter((item) => !LEFT_OPEN.has(item.key))) {
    for (let slot = 0; slot < shift.capacity; slot += 1) {
      const candidates = org.people
        .filter((person) => person.kind === "staff" && person.roles.includes(shift.role))
        .filter((person) => fits(holdings.get(person.id), shift, person, restMs))
        .filter((person) => !holdings.get(person.id).includes(shift))
        .sort((a, b) => holdings.get(a.id).length - holdings.get(b.id).length);
      if (candidates.length === 0) continue;
      holdings.get(candidates[0].id).push(shift);
      result.push({ shiftId: shift.shiftId, personId: candidates[0].id });
    }
  }
  return result;
}

export async function seedDemo({ ledger, org, clock }) {
  const nowMs = clock.now();
  const shifts = demoShifts(nextMonday(nowMs));
  const creates = shifts.map(({ key, ...payload }) => ({ type: "create_shift", payload }));
  const assigns = placements(shifts, org).map((payload) => ({ type: "assign", payload }));
  const dates = [...new Set(shifts.map(s => s.start.slice(0, 10)))];
  const availability = org.people.filter(p => p.kind === "staff").flatMap(({ id: personId }) =>
    dates.map(date => ({ type: "set_availability", payload: { personId, date,
      windows: [{ start: date + "T06:00:00Z", end: date + "T22:00:00Z" }] } })));
  const ops = [...creates, ...assigns, ...availability].map((op, index) => wire(index + 1, nowMs, op.type, op.payload));
  const results = await ledger.submit(MANAGER, "seed-manager", ops);
  return { shifts: shifts.length, confirmed: results.filter((r) => r.outcome === "confirmed").length };
}

