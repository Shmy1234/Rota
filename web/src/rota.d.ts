declare module "@rota/sync" {
  type Org = import("./types").Org;
  type View = import("./types").View;
  type OpStatus = import("./types").OpStatus;
  type Operation = import("./types").Operation;
  export interface Transport {
    push(clientId: string, ops: unknown[]): Promise<unknown>;
    pull(afterSeq: number, limit: number): Promise<{ entries: unknown[]; head: number }>;
  }
  export interface ReplicaStore {
    load(): Promise<unknown>;
    save(data: unknown): Promise<void>;
  }
  export interface Replica {
    clientId: string;
    submit(operation: Operation): Promise<{ clientSeq: number }>;
    view(): View;
    status(clientSeq: number): OpStatus;
    cursor(): number;
    sync(transport: Transport): Promise<{ pushed: number; pulled: number }>;
  }
  export function createReplica(options: {
    clientId: string;
    actorId: string;
    store: ReplicaStore;
    clock: { now(): number };
    org?: Org;
  }): Promise<Replica>;
  export function memoryReplicaStore(): ReplicaStore;
  export function httpTransport(options: { baseUrl: string; token: string; fetch: typeof fetch }): Transport;
  export class HttpError extends Error {
    status: number;
    code?: string;
  }
}
