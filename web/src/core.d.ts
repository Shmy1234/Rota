declare module "@rota/core" {
  export function applyExclusive(
    state: import("./types").State,
    context: { org: import("./types").Org; nowMs: number },
    entry: { type: "claim_shift"; actorId: string; payload: import("./types").Assignment },
  ): { ok: boolean; reason?: string };
}
