import { createReplica } from "@rota/sync";
import type { Transport } from "@rota/sync";
import { newId } from "./format";
import { fetchOrg } from "./api";
import { initialReplica, matchesEntry, matchesOrg, parseReplica } from "./replicaData";
import type { Operation, Org, Session } from "./types";

export class Superseded extends Error {}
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
      localStorage.setItem(mapping, clientId);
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
  const { clientId, personId, key, org } = account;

  async function snapshot(local = false) {
    check();
    let version = localStorage.getItem(key);
    if (!version) throw new InvalidReplica();
    const unchanged = () => {
      check();
      if (localStorage.getItem(key) !== version) throw new Superseded();
    };
    const save = async (data: unknown) => {
      unchanged();
      const next = JSON.stringify(data);
      if (next === version) return;
      if (!local) {
        try {
          parseReplica(next, account, org);
        } catch {
          throw new InvalidReplica();
        }
      }
      localStorage.setItem(key, next);
      version = next;
    };
    try {
      const { data, minimum, tail } = parseReplica(version, account, org);
      const replica = await createReplica({
        clientId, actorId: personId, org, clock: { now: () => Date.now() },
        store: { load: async () => data, save: (next) => local ? save(next) : lock(() => save(next)) },
      });
      return { replica, minimum, tail, unchanged };
    } catch {
      throw new InvalidReplica();
    }
  }

  return {
    ...account,
    read: () => lock(async () => (await snapshot()).replica),
    submit: (op: Operation) => lock(async () => (await snapshot(true)).replica.submit(op)),
    async sync(transport: Transport) {
      const { replica, minimum, tail, unchanged } = await lock(() => snapshot());
      const validateOrg = async () => {
        const live = await fetchOrg(signal);
        if (!live || !matchesOrg(org, live)) throw new InvalidReplica();
        check();
      };
      const validateHead = (head: number) => {
        if (!Number.isSafeInteger(head) || head < Math.max(minimum, replica.cursor())) throw new InvalidReplica();
      };
      await replica.sync({
        push: async (id, ops) => {
          await validateOrg();
          const { head, entries } = await transport.pull(Math.max(0, replica.cursor() - 1), 1);
          validateHead(head);
          if (tail && !matchesEntry(tail, entries[0])) throw new InvalidReplica();
          unchanged();
          return transport.push(id, ops);
        },
        pull: async (after, limit) => {
          await validateOrg();
          const page = await transport.pull(after, limit);
          validateHead(page.head);
          return page;
        },
      });
    },
    check,
  };
}

export type BrowserReplica = Awaited<ReturnType<typeof openBrowserReplica>>;
