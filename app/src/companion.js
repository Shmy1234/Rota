import { createReplica } from "@rota/sync";

function serialize() {
  let queue = Promise.resolve();
  return (work) => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
}

const byStart = (a, b) => Date.parse(a.start) - Date.parse(b.start);
const holders = (state, shiftId) => state.assignments.filter((item) => item.shiftId === shiftId).map((item) => item.personId);

function claimsOf(view, personId) {
  const mine = (operation) => operation.type === "claim_shift" && operation.payload.personId === personId;
  return { pending: view.pending.filter(mine), rejected: view.rejected.filter(mine) };
}

function withShift(state, operation) {
  const id = operation.payload.shiftId;
  return { ...state.shifts[id], id, clientSeq: operation.clientSeq, ...(operation.reason ? { reason: operation.reason } : {}) };
}

function isOpen(state, person, now, waiting) {
  return ([id, shift]) => {
    const taken = holders(state, id);
    return !shift.cancelled && Date.parse(shift.start) > now && person.roles.includes(shift.role)
      && taken.length < shift.capacity && !taken.includes(person.id) && !waiting.has(id);
  };
}

function readView(view, person, now) {
  const state = view.confirmed;
  const claims = claimsOf(view, person.id);
  const waiting = new Set(claims.pending.map((operation) => operation.payload.shiftId));
  const listed = (entries) => entries.map(([id, shift]) => ({ ...shift, id })).sort(byStart);
  const mine = Object.entries(state.shifts)
    .filter(([id, shift]) => !shift.cancelled && Date.parse(shift.end) > now && holders(state, id).includes(person.id));
  return {
    open: listed(Object.entries(state.shifts).filter(isOpen(state, person, now, waiting))),
    pending: claims.pending.map((operation) => withShift(state, operation)).sort(byStart),
    confirmed: listed(mine),
    rejected: claims.rejected.map((operation) => withShift(state, operation)).reverse(),
  };
}

export async function openCompanion({ personId, org, store, clock, newClientId }) {
  const saved = await store.load();
  const known = saved?.org ?? org;
  const person = known?.people.find((candidate) => candidate.id === personId);
  if (!person) throw new Error("No cached schedule for this person");
  const replica = await createReplica({ clientId: saved?.clientId ?? newClientId(), actorId: personId, store, clock, org: known });
  const exclusive = serialize();
  const read = () => readView(replica.view(), person, clock.now());

  return Object.freeze({
    person,
    read,
    claim: (shiftId) =>
      exclusive(async () => {
        if (read().pending.some((item) => item.id === shiftId)) return undefined;
        return replica.submit({ type: "claim_shift", payload: { shiftId, personId } });
      }),
    sync: (transport) =>
      exclusive(async () => {
        const waiting = read().pending;
        const result = await replica.sync(transport);
        const confirmed = waiting.filter((item) => replica.status(item.clientSeq).status === "confirmed");
        return { ...result, confirmed: confirmed.map((item) => item.id) };
      }),
  });
}
