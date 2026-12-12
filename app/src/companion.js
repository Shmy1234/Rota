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

const SWAP_ACTIONS = ["propose_swap", "accept_swap", "decline_swap"];
const swapOps = (operations) => operations.filter((operation) => SWAP_ACTIONS.includes(operation.type));

function swapState(view, id, swap) {
  const waiting = swapOps(view.pending).some((operation) => operation.payload.swapId === id);
  if (waiting || !Object.hasOwn(view.confirmed.swaps, id)) return { state: "pending" };
  if (swap.status !== "open") return { state: swap.status };
  const rejected = swapOps(view.rejected).findLast((operation) => operation.payload.swapId === id);
  return rejected ? { state: "rejected", reason: rejected.reason } : { state: "open" };
}

function readSwaps(view, person) {
  const all = { ...view.local.swaps, ...view.confirmed.swaps };
  const listed = (side) => Object.entries(all).filter(([, swap]) => swap[side] === person.id)
    .map(([id, swap]) => ({ ...swap, id, ...swapState(view, id, swap) }));
  return { outgoing: listed("fromPersonId"), incoming: listed("toPersonId") };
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
    swaps: readSwaps(view, person),
  };
}

export async function openCompanion({ personId, org, store, clock, newClientId, newId }) {
  const saved = await store.load();
  const known = saved?.org ?? org;
  const person = known?.people.find((candidate) => candidate.id === personId);
  if (!person) throw new Error("No cached schedule for this person");
  const replica = await createReplica({ clientId: saved?.clientId ?? newClientId(), actorId: personId, store, clock, org: known });
  const exclusive = serialize();
  const read = () => readView(replica.view(), person, clock.now());
  const answer = (type, swapId) =>
    exclusive(async () => {
      const swap = read().swaps.incoming.find((item) => item.id === swapId);
      if (!swap || !["open", "rejected"].includes(swap.state)) throw new Error(`${swapId} is not an open swap`);
      return replica.submit({ type, payload: { swapId } });
    });

  return Object.freeze({
    person,
    read,
    shifts: () => replica.view().confirmed.shifts,
    claim: (shiftId) =>
      exclusive(async () => {
        if (read().pending.some((item) => item.id === shiftId)) return undefined;
        return replica.submit({ type: "claim_shift", payload: { shiftId, personId } });
      }),
    proposeSwap: (shiftId, toPersonId, counterShiftId) =>
      exclusive(() => replica.submit({ type: "propose_swap",
        payload: { swapId: newId(), shiftId, toPersonId, counterShiftId } })),
    acceptSwap: (swapId) => answer("accept_swap", swapId),
    declineSwap: (swapId) => answer("decline_swap", swapId),
    sync: (transport) =>
      exclusive(async () => {
        const waiting = read().pending;
        const result = await replica.sync(transport);
        const confirmed = waiting.filter((item) => replica.status(item.clientSeq).status === "confirmed");
        return { ...result, confirmed: confirmed.map((item) => item.id) };
      }),
  });
}
