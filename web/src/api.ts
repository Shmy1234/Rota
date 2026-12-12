import type { Org, Session, State } from "./types";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const text = await response.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new ApiError(response.status, body?.error ?? "request_failed");
  return body as T;
}

export async function login(username: string, password: string, signal?: AbortSignal): Promise<Session> {
  const body = await call<{ refreshToken: string; token: string; expiresAt: string; person: { id: string } }>("/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
    signal,
  });
  return { refreshToken: body.refreshToken, token: body.token, personId: body.person.id, expiresAt: body.expiresAt };
}

export async function fetchOrg(signal?: AbortSignal): Promise<Org> {
  return (await call<{ org: Org }>("/v1/org", { signal })).org;
}

export async function fetchHead(token: string): Promise<number> {
  const body = await call<{ head: number }>("/v1/ops?after=0&limit=1", {
    headers: { authorization: `Bearer ${token}` },
  });
  return body.head;
}

export async function fetchState(token: string): Promise<State> {
  return call<State>("/v1/state", { headers: { authorization: `Bearer ${token}` } });
}

function refreshBody(refreshToken: string) {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshToken }) };
}

export async function rotate(refreshToken: string): Promise<Session> {
  const body = await call<Session & { person: { id: string } }>("/v1/auth/refresh", refreshBody(refreshToken));
  return { token: body.token, refreshToken: body.refreshToken, expiresAt: body.expiresAt, personId: body.person.id };
}

export const revoke = (refreshToken: string) => call<void>("/v1/auth/logout", refreshBody(refreshToken));

export type ProposalResult = {
  status: "optimal" | "feasible" | "unknown" | "infeasible";
  assignments: State["assignments"];
  metrics: { undesirableSpread: number; preferSatisfied: number; preferTotal: number; avoidViolated: number };
};

export function generate(token: string, weekStart: string) {
  return call<ProposalResult>("/v1/schedule/generate", {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ weekStart }),
  });
}
