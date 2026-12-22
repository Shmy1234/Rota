import { parseHlc, parseId, parseOperation, parseOrganization, ZERO_HLC } from "@rota/core";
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

function validateQueue(data: Record<string, unknown>) {
  if (!Array.isArray(data.ops)) throw Error("Missing operations");
  data.ops.forEach((operation: unknown, index: number) => {
    const item = validateOperation(operation);
    const statuses = ["pending", "confirmed", "accepted", "rejected"];
    if (item.clientSeq !== index + 1 || typeof item.status !== "string" || !statuses.includes(item.status)) throw Error("Invalid queue");
    if (!Number.isSafeInteger(item.observedSeq) || Number(item.observedSeq) < 0) throw Error("Invalid observation");
  });
}

export function parseReplica(raw: string, owner: Owner, live?: Org) {
  parseId(owner.clientId, "clientId");
  parseId(owner.personId, "actorId");
  const data = record(JSON.parse(raw));
  if (data.clientId !== owner.clientId || data.actorId !== owner.personId) throw Error("Wrong replica owner");
  const org = parseOrganization(data.org, "org");
  if (!org.people.some(({ id }) => id === owner.personId)) throw Error("Unknown member");
  if (live && JSON.stringify(org) !== JSON.stringify(parseOrganization(live, "org"))) throw Error("Wrong organization");
  parseHlc(data.hlc, "hlc");
  validateHistory(data);
  validateQueue(data);
  return { data, org };
}
