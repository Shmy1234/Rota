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

export async function login(username: string, password: string): Promise<Session> {
  const body = await call<{ token: string; expiresAt: string; person: { id: string } }>("/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return { token: body.token, personId: body.person.id, expiresAt: body.expiresAt };
}

export async function fetchOrg(): Promise<Org> {
  return (await call<{ org: Org }>("/v1/org")).org;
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
