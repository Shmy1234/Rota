import { createReplica, httpTransport, memoryReplicaStore } from "@rota/sync";
import type { Replica, Transport } from "@rota/sync";
import { fetchOrg, login } from "./api";
import { DAY_MS, dateOf, instantMs, mondayOf, nameOf, newId } from "./format";
import type { Org, Shift, State } from "./types";

export const PHONES = ["p03", "p04"] as const;
export type PhoneId = typeof PHONES[number];
export type Frame = "ready" | "offline" | "pending" | "firstVerdict" | "resolved";
type Phone = { replica: Replica; transport: Transport; claim?: number };
export type Scene = { phones: Record<PhoneId, Phone>; org: Org; shiftId: string; shift: Shift };

async function open(personId: string, org: Org, signal: AbortSignal): Promise<Phone> {
  const { demoAccounts } = await import("./fixtureAccounts");
  const account = demoAccounts.find((candidate) => candidate.id === personId);
  if (!account) throw new Error("Demo account is missing");
  const session = await login(account.username, account.password, signal);
  const replica = await createReplica({
    clientId: newId("demo-" + personId), actorId: personId, org,
    store: memoryReplicaStore(), clock: { now: () => Date.now() },
  });
  const transport = httpTransport({
    baseUrl: location.origin, token: session.token,
    fetch: (input, init) => fetch(input, { ...init, signal }),
  });
  return { replica, transport };
}

const DEMO_PREFIX = "demo-close";

function busyWeek(state: State, monday: number): boolean {
  return state.assignments.some(({ shiftId, personId }) => {
    const shift = state.shifts[shiftId];
    const start = instantMs(shift.start);
    return (PHONES as readonly string[]).includes(personId) && !shift.cancelled && start >= monday && start < monday + 7 * DAY_MS;
  });
}

function demoDate(state: State, now: number): string {
  let monday = mondayOf(now) + 14 * DAY_MS;
  while (busyWeek(state, monday)) monday += 7 * DAY_MS;
  return dateOf(monday);
}

async function retireEarlierScenes(manager: Phone, now: number): Promise<void> {
  const live = Object.entries(manager.replica.view().confirmed.shifts)
    .filter(([id, shift]) => id.startsWith(DEMO_PREFIX) && !shift.cancelled && instantMs(shift.start) > now);
  for (const [shiftId] of live) await manager.replica.submit({ type: "cancel_shift", payload: { shiftId } });
}

export async function openScene(signal: AbortSignal): Promise<Scene> {
  const org = await fetchOrg(signal);
  const [manager, cal, dee] = await Promise.all([open("m01", org, signal), ...PHONES.map((id) => open(id, org, signal))]);
  await manager.replica.sync(manager.transport);
  await retireEarlierScenes(manager, Date.now());
  await manager.replica.sync(manager.transport);
  const shiftId = newId(DEMO_PREFIX);
  const date = demoDate(manager.replica.view().confirmed, Date.now());
  const payload = { shiftId, role: "barista", start: date + "T19:00:00Z", end: date + "T22:00:00Z", capacity: 1, undesirable: true };
  await manager.replica.submit({ type: "create_shift", payload });
  await manager.replica.sync(manager.transport);
  await Promise.all([cal.replica.sync(cal.transport), dee.replica.sync(dee.transport)]);
  const shift = cal.replica.view().confirmed.shifts[shiftId];
  if (!shift || !dee.replica.view().confirmed.shifts[shiftId]) throw new Error("Demo shift did not reach both replicas");
  return { org, phones: { p03: cal, p04: dee }, shiftId, shift };
}

async function queueClaim(scene: Scene, id: PhoneId): Promise<void> {
  const phone = scene.phones[id];
  if (phone.claim !== undefined) return;
  const { clientSeq } = await phone.replica.submit({ type: "claim_shift", payload: { shiftId: scene.shiftId, personId: id } });
  phone.claim = clientSeq;
}

export async function advance(scene: Scene, frame: Frame, first: PhoneId): Promise<Frame> {
  if (frame === "ready") return "offline";
  if (frame === "offline") {
    await Promise.all(PHONES.map((id) => queueClaim(scene, id)));
    return "pending";
  }
  const firstPhone = scene.phones[first];
  if (frame === "pending") {
    await firstPhone.replica.sync(firstPhone.transport);
    return "firstVerdict";
  }
  if (frame === "firstVerdict") {
    const second = scene.phones[first === "p03" ? "p04" : "p03"];
    await second.replica.sync(second.transport);
    await firstPhone.replica.sync(firstPhone.transport);
    return "resolved";
  }
  return frame;
}

export function verdict(scene: Scene, id: PhoneId, frame: Frame, first: PhoneId) {
  const { replica, claim } = scene.phones[id];
  const state = replica.view().confirmed;
  const assignment = state.assignments.find((item) => item.shiftId === scene.shiftId);
  const online = frame === "ready" || frame === "resolved" || (frame === "firstVerdict" && id === first);
  return {
    online,
    holder: assignment && nameOf(scene.org, assignment.personId),
    outcome: claim === undefined || frame === "offline" ? undefined : replica.status(claim),
  };
}
