import { createReplica } from "@rota/sync";
import type { Transport } from "@rota/sync";
import { assignedShifts, SwapShiftUnavailable } from "./returnShifts";
import { newId } from "./format";
import { fetchOrg } from "./api";
import { adoptOrg, initialReplica, matchesEntry, parseReplica } from "./replicaData";
import type { Operation, Org, Session } from "./types";

export class Superseded extends Error {}
class RosterChanged extends Superseded {}
export class InvalidReplica extends Error {}
export class MissingMapping extends InvalidReplica {}

function hasReplica(personId: string) {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith("rota:replica:")) continue;
    if (key.startsWith(`rota:replica:web-${personId}-`)) return true;
    try {
      if (JSON.parse(localStorage.getItem(key) ?? "null")?.actorId === personId) return true;
    } catch {
      continue;
    }
  }
  return false;
}

export async function openBrowserReplica(session: Session, live: Org | undefined, signal: AbortSignal) {
  const { personId } = session;
  const mapping = `rota:client:${personId}`;
  const lock = async <T>(work: () => Promise<T>): Promise<T> => await navigator.locks.request(mapping, { signal }, work);

  function checkSession() {
    signal.throwIfAborted();
    const current = JSON.parse(localStorage.getItem("rota:session") ?? "null");
    if (current?.personId !== personId || current.token !== session.token || current.refreshToken !== session.refreshToken) {
      throw new InvalidReplica();
    }
  }

  return lock(async () => {
    checkSession();
    const mapped = localStorage.getItem(mapping);
    const clientId = mapped ?? newId(`web-${personId}`);
    const owner = { personId, clientId };
    const key = `rota:replica:${clientId}`;
    if (mapped === null) {
      if (hasReplica(personId)) throw new MissingMapping();
      if (!live || localStorage.getItem(key) !== null) throw new InvalidReplica();
      const raw = JSON.stringify(initialReplica(owner, live));
      parseReplica(raw, owner);
      localStorage.setItem(key, raw);
      try {
        localStorage.setItem(mapping, clientId);
      } catch (failure) {
        if (localStorage.getItem(mapping) === null && localStorage.getItem(key) === raw) localStorage.removeItem(key);
        throw failure;
      }
    }
    const raw = localStorage.getItem(key);
    if (!raw) throw new InvalidReplica();
    const { org } = parseReplica(raw, owner, live);
    const current = () => {
      checkSession();
      if (localStorage.getItem(mapping) !== clientId) throw new InvalidReplica();
    };
    return coordinate({ ...owner, org, key, mapping }, current, lock, signal);
  });
}

type Account = { personId: string; clientId: string; org: Org; key: string; mapping: string };
type Lock = <T>(work: () => Promise<T>) => Promise<T>;

function coordinate(account: Account, check: () => void, lock: Lock, signal: AbortSignal) {
  const { clientId, personId, key } = account;
  let { org } = account;

  async function snapshot(local = false) {
    check();
    let version = localStorage.getItem(key);
    if (!version) throw new InvalidReplica();
    const unchanged = () => {
      check();
      if (localStorage.getItem(key) !== version) throw new Superseded();
    };
    let checkpoint: ReturnType<typeof parseReplica>;
    const save = async (data: unknown) => {
      unchanged();
      const next = JSON.stringify(data);
      if (next === version) return;
      if (!local) {
        try {
          checkpoint = parseReplica(next, account, org);
        } catch {
          throw new InvalidReplica();
        }
      }
      localStorage.setItem(key, next);
      version = next;
    };
    try {
      checkpoint = parseReplica(version, account, org);
      const replica = await createReplica({
        clientId, actorId: personId, org, clock: { now: () => Date.now() },
        store: { load: async () => checkpoint.data, save: (next) => local ? save(next) : lock(() => save(next)) },
      });
      return { replica, checkpoint: () => checkpoint, unchanged };
    } catch {
      throw new InvalidReplica();
    }
  }

  async function refreshOrg() {
    const live = await fetchOrg(signal);
    check();
    let next: ReturnType<typeof adoptOrg>;
    try {
      next = adoptOrg(org, live);
    } catch {
      throw new InvalidReplica();
    }
    if (!next.changed) return;
    org = next.org;
    throw new RosterChanged();
  }

  async function syncOnce(transport: Transport) {
    const { replica, checkpoint, unchanged } = await lock(() => snapshot());
    const readPage = async (after: number, limit: number) => {
      await refreshOrg();
      const overlap = after > 0 ? 1 : 0;
      const { entries, head } = await transport.pull(after - overlap, limit);
      const { minimum, tail } = checkpoint();
      if (!Number.isSafeInteger(head) || head < minimum) throw new InvalidReplica();
      if (overlap && !matchesEntry(tail, entries[0])) throw new InvalidReplica();
      unchanged();
      return { head, entries: entries.slice(overlap) };
    };
    await replica.sync({
      push: async (id, ops) => {
        await readPage(replica.cursor(), 1);
        unchanged();
        return transport.push(id, ops);
      },
      pull: (after, limit) => readPage(after, after > 0 ? limit + 1 : limit),
    });
  }

  return {
    ...account,
    get org() {
      return org;
    },
    read: () => lock(async () => (await snapshot()).replica),
    submit: (op: Operation) => lock(async () => {
      const { replica } = await snapshot(true);
      if (op.type === "propose_swap") {
        const { shiftId, toPersonId, counterShiftId } = op.payload;
        const state = replica.view().local;
        const assigned = (person: unknown, id: unknown) =>
          assignedShifts(state, person).some((a) => a.shiftId === id);
        if (!assigned(personId, shiftId) || (counterShiftId !== null && !assigned(toPersonId, counterShiftId))) {
          throw new SwapShiftUnavailable();
        }
      }
      return replica.submit(op);
    }),
    async sync(transport: Transport) {
      try {
        await syncOnce(transport);
      } catch (failure) {
        if (!(failure instanceof RosterChanged)) throw failure;
        await syncOnce(transport);
      }
    },
    check,
  };
}

export type BrowserReplica = Awaited<ReturnType<typeof openBrowserReplica>>;
