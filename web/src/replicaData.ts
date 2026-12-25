import { isExclusive, parseHlc, parseId, parseOperation, parseOrganization, ZERO_HLC } from "@rota/core";
import type { Org } from "./types";

export type Owner = { personId: string; clientId: string };

export function initialReplica({ personId, clientId }: Owner, org: Org) {
  return { clientId, actorId: personId, org, hlc: ZERO_HLC, ops: [], entries: [], cursor: 0 };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid replica record");
  return value as Record<string, unknown>;
}

function validateOperation(value: unknown) {
  const item = record(value);
  parseHlc(item.hlc, "hlc");
  parseOperation({ type: item.type, payload: item.payload }, "operation");
  if (!Number.isSafeInteger(item.clientSeq) || Number(item.clientSeq) < 1) throw Error("Invalid sequence");
  return item;
}

function validateHistory(data: Record<string, unknown>) {
  if (!Array.isArray(data.entries) || data.cursor !== data.entries.length) throw Error("Invalid cursor");
  data.entries.forEach((entry: unknown, index: number) => {
    const item = validateOperation(entry);
    parseId(item.actorId, "actorId");
    parseId(item.clientId, "clientId");
    if (item.seq !== index + 1) throw Error("Invalid log order");
  });
}

function signature(item: Record<string, unknown>) {
  const operation = parseOperation({ type: item.type, payload: item.payload }, "operation");
  return JSON.stringify([item.clientSeq, parseHlc(item.hlc, "hlc"), operation]);
}

function validateVerdict(item: Record<string, unknown>, entries: unknown[], owner: Owner) {
  const { status, reason, seq, observedSeq } = item;
  if (!Number.isSafeInteger(observedSeq) || Number(observedSeq) < 0 || Number(observedSeq) > entries.length) {
    throw Error("Invalid observation");
  }
  if (status === "pending" && seq === undefined && reason === undefined) return;
  if (status === "rejected" && seq === undefined && typeof reason === "string" && reason.trim()) return;
  const expected = isExclusive(String(item.type)) ? "confirmed" : "accepted";
  if (status !== expected || reason !== undefined || !Number.isSafeInteger(seq) || Number(seq) <= Number(observedSeq)) {
    throw Error("Invalid verdict");
  }
  if (Number(seq) > entries.length) return;
  const entry = record(entries[Number(seq) - 1]);
  if (entry.actorId !== owner.personId || entry.clientId !== owner.clientId || signature(entry) !== signature(item)) {
    throw Error("Verdict disagrees with history");
  }
}

function validateQueue(data: Record<string, unknown>, owner: Owner) {
  if (!Array.isArray(data.ops) || !Array.isArray(data.entries)) throw Error("Missing operations");
  const entries = data.entries;
  let last = 0;
  let waiting = false;
  for (const [index, operation] of data.ops.entries()) {
    const item = validateOperation(operation);
    if (item.clientSeq !== index + 1 || (waiting && item.status !== "pending")) throw Error("Invalid queue");
    validateVerdict(item, entries, owner);
    waiting = item.status === "pending";
    if (item.seq !== undefined) {
      if (Number(item.seq) <= last) throw Error("Invalid sequence order");
      last = Number(item.seq);
    }
  }
  for (const entry of entries) {
    if (entry.clientId !== owner.clientId) continue;
    if (entry.actorId !== owner.personId || data.ops[entry.clientSeq - 1]?.seq !== entry.seq) {
      throw Error("Unexpected client entry");
    }
  }
  return Math.max(last, entries.length);
}

const rules = (org: Org) => JSON.stringify({ ...org, people: [] });

export function adoptOrg(saved: Org, live: unknown) {
  const org = parseOrganization(live, "org");
  if (rules(saved) !== rules(org)) throw Error("Wrong organization");
  return { org, changed: JSON.stringify(saved) !== JSON.stringify(org) };
}

function requireMember(org: Org, personId: string) {
  if (!org.people.some(({ id }) => id === personId)) throw Error("Unknown member");
}

export function matchesEntry(saved: unknown, live: unknown) {
  if (!live) return false;
  const left = record(saved);
  const right = record(live);
  return left.seq === right.seq && left.clientId === right.clientId && left.actorId === right.actorId &&
    signature(left) === signature(right);
}

export function parseReplica(raw: string, owner: Owner, live?: Org) {
  parseId(owner.clientId, "clientId");
  parseId(owner.personId, "actorId");
  const data = record(JSON.parse(raw));
  if (data.clientId !== owner.clientId || data.actorId !== owner.personId) throw Error("Wrong replica owner");
  const saved = parseOrganization(data.org, "org");
  requireMember(saved, owner.personId);
  const org = live ? adoptOrg(saved, live).org : saved;
  requireMember(org, owner.personId);
  parseHlc(data.hlc, "hlc");
  validateHistory(data);
  const minimum = validateQueue(data, owner);
  return { data: { ...data, org }, org, minimum, tail: (data.entries as unknown[]).at(-1) };
}
