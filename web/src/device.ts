import { createReplica, httpTransport, HttpError, memoryReplicaStore } from "@rota/sync";
import type { Replica, ReplicaStore, Transport } from "@rota/sync";
import { fetchHead } from "./api";
import type { Operation, Org, OpStatus, View } from "./types";

export type Connection = "online" | "offline" | "unreachable";
export type DeviceSnapshot = {
  view: View;
  connection: Connection;
  syncing: boolean;
  lastSyncAt: number | undefined;
  error: string | undefined;
  needsReset: boolean;
};

class OfflineError extends Error {}

export function localStore(key: string): ReplicaStore {
  return {
    load: async () => {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : undefined;
    },
    save: async (data) => localStorage.setItem(key, JSON.stringify(data)),
  };
}

export type DeviceOptions = {
  token: string;
  personId: string;
  org: Org;
  clientId: string;
  store?: ReplicaStore;
  autoSyncMs?: number;
};

export class Device {
  readonly personId: string;
  readonly clientId: string;
  private online = true;
  private reachable = true;
  private syncing = false;
  private lastSyncAt: number | undefined;
  private error: string | undefined;
  private needsReset = false;
  private listeners = new Set<() => void>();
  private current: DeviceSnapshot;
  private timer: number | undefined;

  private transport: Transport;

  private constructor(private replica: Replica, inner: Transport, options: DeviceOptions) {
    this.transport = this.gate(inner);
    this.personId = options.personId;
    this.clientId = options.clientId;
    this.current = this.build();
    this.timer = window.setInterval(() => void this.tick(), options.autoSyncMs ?? 4000);
  }

  static async open(options: DeviceOptions): Promise<Device> {
    const store = options.store ?? memoryReplicaStore();
    const clock = { now: () => Date.now() };
    const replica = await createReplica({
      clientId: options.clientId,
      actorId: options.personId,
      store,
      clock,
      org: options.org,
    });
    const head = await fetchHead(options.token).catch(() => undefined);
    if (head !== undefined && head < replica.cursor()) {
      await store.save(undefined);
      return Device.open({ ...options, clientId: `${options.clientId}-r${Date.now().toString(36)}` });
    }
    const inner = httpTransport({ baseUrl: location.origin, token: options.token, fetch: (...args) => fetch(...args) });
    return new Device(replica, inner, options);
  }

  private gate(inner: Transport): Transport {
    const check = () => {
      if (!this.online) throw new OfflineError();
    };
    return {
      push: async (clientId, ops) => (check(), inner.push(clientId, ops)),
      pull: async (after, limit) => (check(), inner.pull(after, limit)),
    };
  }

  private build(): DeviceSnapshot {
    const connection: Connection = !this.online ? "offline" : this.reachable ? "online" : "unreachable";
    return {
      view: this.replica.view(),
      connection,
      syncing: this.syncing,
      lastSyncAt: this.lastSyncAt,
      error: this.error,
      needsReset: this.needsReset,
    };
  }

  private publish(): void {
    this.current = this.build();
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): DeviceSnapshot => this.current;

  status(clientSeq: number): OpStatus {
    return this.replica.status(clientSeq);
  }

  setOnline(value: boolean): void {
    this.online = value;
    this.publish();
    if (value) void this.sync();
  }

  async submit(operation: Operation): Promise<number> {
    const { clientSeq } = await this.replica.submit(operation);
    this.publish();
    void this.sync();
    return clientSeq;
  }

  private inflight: Promise<void> | undefined;

  async sync(): Promise<void> {
    if (!this.online) return;
    if (this.inflight) await this.inflight;
    if (!this.online) return;
    this.inflight = this.runSync();
    try {
      await this.inflight;
    } finally {
      this.inflight = undefined;
    }
  }

  private async runSync(): Promise<void> {
    this.syncing = true;
    this.publish();
    try {
      await this.replica.sync(this.transport);
      this.reachable = true;
      this.error = undefined;
      this.lastSyncAt = Date.now();
    } catch (failure) {
      this.handleFailure(failure);
    } finally {
      this.syncing = false;
      this.publish();
    }
  }

  private handleFailure(failure: unknown): void {
    if (failure instanceof HttpError) {
      this.reachable = true;
      this.error = `The server refused the sync (${failure.code ?? failure.status}).`;
      this.needsReset = failure.status === 409;
    } else if (!(failure instanceof OfflineError)) {
      this.reachable = false;
      this.error = "Cannot reach the server. Your changes are saved on this device.";
    }
  }

  private async tick(): Promise<void> {
    if (!document.hidden) await this.sync();
  }

  close(): void {
    window.clearInterval(this.timer);
    this.listeners.clear();
  }
}
