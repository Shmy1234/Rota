import { httpTransport, HttpError } from "@rota/sync";
import type { Replica, Transport } from "@rota/sync";
import { InvalidReplica, Superseded } from "./browserReplica";
import type { BrowserReplica } from "./browserReplica";
import { SwapShiftUnavailable } from "./returnShifts";
import { fetchHead } from "./api";
import type { Operation, Org, OpStatus, View } from "./types";

export type Connection = "online" | "offline" | "unreachable";
export type DeviceSnapshot = {
  view: View;
  connection: Connection;
  syncing: boolean;
  lastSyncAt: number | undefined;
  error: string | undefined;
};

class OfflineError extends Error {}

export class Device {
  readonly personId: string;
  private online = true;
  private reachable = true;
  private syncing = false;
  private lastSyncAt: number | undefined;
  private error: string | undefined;
  private listeners = new Set<() => void>();
  private current: DeviceSnapshot;
  private timer: number | undefined;

  private transport: Transport;

  private constructor(
    private replica: Replica,
    inner: Transport,
    private account: BrowserReplica,
    private fail: () => void,
  ) {
    this.transport = this.gate(inner);
    this.personId = account.personId;
    this.current = this.build();
    this.timer = window.setInterval(() => void this.tick(), 4000);
    window.addEventListener("storage", this.changed);
  }

  get org(): Org {
    return this.account.org;
  }

  static async open(account: BrowserReplica, token: string, signal: AbortSignal, fail: () => void): Promise<Device> {
    const replica = await account.read();
    const head = await fetchHead(token).catch(() => undefined);
    if (head !== undefined && head < replica.cursor()) throw new InvalidReplica();
    const inner = httpTransport({
      baseUrl: location.origin, token, fetch: (input, init) => fetch(input, { ...init, signal }),
    });
    return new Device(await account.read(), inner, account, fail);
  }

  private changed = (event: StorageEvent) => {
    if (event.key === null || event.key === this.account.key || event.key === this.account.mapping) {
      void this.refresh();
    }
  };

  private async refresh() {
    try {
      this.replica = await this.account.read();
      this.publish();
    } catch {
      this.fail();
    }
  }

  private gate(inner: Transport): Transport {
    const check = () => {
      this.account.check();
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
    try {
      const { clientSeq } = await this.account.submit(operation);
      await this.refresh();
      void this.sync();
      return clientSeq;
    } catch (error) {
      if (error instanceof SwapShiftUnavailable) await this.refresh();
      if (error instanceof InvalidReplica) this.fail();
      throw error;
    }
  }

  private requested = false;

  async sync(): Promise<void> {
    if (!this.online) return;
    this.requested = true;
    if (this.syncing) return;
    this.syncing = true;
    this.publish();
    try {
      while (this.requested && this.online) {
        this.requested = false;
        await this.runSync();
      }
    } finally {
      this.syncing = false;
      this.publish();
    }
  }

  private async runSync(): Promise<void> {
    try {
      await this.account.sync(this.transport);
      this.reachable = true;
      this.error = undefined;
      this.lastSyncAt = Date.now();
    } catch (failure) {
      if (failure instanceof InvalidReplica) return this.fail();
      if (!(failure instanceof Superseded)) this.handleFailure(failure);
    } finally {
      await this.refresh();
    }
  }

  private handleFailure(failure: unknown): void {
    if (failure instanceof HttpError) {
      if (failure.status === 409) return this.fail();
      this.reachable = true;
      this.error = `The server refused the sync (${failure.code ?? failure.status}).`;
    } else if (!(failure instanceof OfflineError)) {
      this.reachable = false;
      this.error = "Cannot reach the server. Your changes are saved on this device.";
    }
  }

  private async tick(): Promise<void> {
    if (!document.hidden) await this.sync();
  }

  close(): void {
    this.online = false;
    window.removeEventListener("storage", this.changed);
    window.clearInterval(this.timer);
    this.listeners.clear();
  }
}
