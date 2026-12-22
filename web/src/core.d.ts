declare module "@rota/core" {
  export function isExclusive(type: string): boolean;
  export const ZERO_HLC: { wallMs: number; counter: number };
  export function parseHlc(value: unknown, path: string): unknown;
  export function parseId(value: unknown, path: string): string;
  export function parseOperation(value: unknown, path: string): import("./types").Operation;
  export function parseOrganization(value: unknown, path: string): import("./types").Org;
  export function applyExclusive(
    state: import("./types").State,
    context: { org: import("./types").Org; nowMs: number },
    entry: { type: "claim_shift"; actorId: string; payload: import("./types").Assignment },
  ): { ok: boolean; reason?: string };
}
