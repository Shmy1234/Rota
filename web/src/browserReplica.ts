import { createReplica } from "@rota/sync";
import type { Replica, Transport } from "@rota/sync";
import { newId } from "./format";
import { initialReplica, parseReplica } from "./replicaData";
import type { Operation, Org, Session } from "./types";

export class Superseded extends Error {}
export class InvalidReplica extends Error {}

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
    return coordinate({ ...owner, org, key, mapping }, current, lock);
  });
}

type Account = { personId: string; clientId: string; org: Org; key: string; mapping: string };
type Lock = <T>(work: () => Promise<T>) => Promise<T>;

function coordinate(account: Account, check: () => void, lock: Lock) {
  const { clientId, personId, key, org } = account;

  async function snapshot(local = false): Promise<Replica> {
    check();
    let version = localStorage.getItem(key);
    if (!version) throw new InvalidReplica();
    const save = async (data: unknown) => {
      check();
      if (localStorage.getItem(key) !== version) throw new Superseded();
      const next = JSON.stringify(data);
      if (next !== version) localStorage.setItem(key, next);
      version = next;
    };
    try {
      const { data } = parseReplica(version, account, org);
      return await createReplica({
        clientId, actorId: personId, org, clock: { now: () => Date.now() },
        store: { load: async () => data, save: (next) => local ? save(next) : lock(() => save(next)) },
      });
    } catch {
      throw new InvalidReplica();
    }
  }

  return {
    ...account,
    read: () => lock(() => snapshot()),
    submit: (op: Operation) => lock(async () => (await snapshot(true)).submit(op)),
    async sync(transport: Transport) {
      const replica = await lock(() => snapshot());
      await replica.sync(transport);
    },
    check,
  };
}

export type BrowserReplica = Awaited<ReturnType<typeof openBrowserReplica>>;
