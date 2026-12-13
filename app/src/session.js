const SCHEMA = "CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)";
const REFRESH_KEY = "rota.session.refresh";
const TOKEN_KEY = "rota.session.token";
const EXPIRY_MARGIN_MS = 60_000;

async function call(fetch, url, init) {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? `http_${response.status}`);
  return body;
}

export async function signInWithSite({ baseUrl, email, password, fetch }) {
  const url = (path) => new URL(path, baseUrl).toString();
  const body = await call(fetch, url("/api/auth/sign-in/email"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const token = body.token ?? body.session?.token;
  const run = await call(fetch, url("/api/runs/schedule-35h-daily"), {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const staff = run.people?.find((p) => p.kind === "staff") ?? run.people?.[0];
  const expiresAt = body.session?.expiresAt ?? new Date(Date.now() + 7 * 86_400_000).toISOString();
  return {
    baseUrl,
    token,
    personId: staff?.id ?? body.user?.id ?? "p01",
    expiresAt,
    org: { name: "Rota", people: run.people ?? [], shifts: run.shifts ?? [] },
  };
}

export async function signIn({ baseUrl, username, password, fetch }) {
  const url = (path) => new URL(path, baseUrl).toString();
  const login = await call(fetch, url("/v1/auth/login"), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }),
  });
  const { org } = await call(fetch, url("/v1/org"), { headers: { authorization: `Bearer ${login.token}` } });
  return { baseUrl, ...(login.refreshToken && { refreshToken: login.refreshToken }), token: login.token, personId: login.person.id, expiresAt: login.expiresAt, org };
}

export async function renew(session, fetch, database, secrets) {
  const response = await call(fetch, new URL("/v1/auth/refresh", session.baseUrl).toString(), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  });
  if (response.person.id !== session.personId) throw new Error("invalid_refresh");
  const { token, refreshToken, expiresAt } = response;
  const fresh = { ...session, token, refreshToken, expiresAt };
  await saveSession(database, secrets, fresh);
  return fresh;
}

export function isExpired(session, nowMs) {
  const expires = Date.parse(session.expiresAt);
  return !Number.isFinite(expires) || nowMs >= expires - EXPIRY_MARGIN_MS;
}

export function tokenFor(session, nowMs) {
  return session.token && !isExpired(session, nowMs) ? session.token : undefined;
}

async function writeRow(database, rest) {
  await database.runAsync("INSERT INTO sessions (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
    JSON.stringify(rest));
}

export async function saveSession(database, secrets, { token, refreshToken, ...rest }) {
  await database.execAsync(SCHEMA);
  if (refreshToken) await secrets.setItemAsync(REFRESH_KEY, refreshToken);
  else await secrets.deleteItemAsync(REFRESH_KEY);
  await secrets.setItemAsync(TOKEN_KEY, token);
  await writeRow(database, rest);
}

export async function loadSession(database, secrets) {
  await database.execAsync(SCHEMA);
  const row = await database.getFirstAsync("SELECT data FROM sessions WHERE id = 1");
  if (!row) return undefined;
  const { token: legacy, ...rest } = JSON.parse(row.data);
  if (legacy) {
    await secrets.setItemAsync(TOKEN_KEY, legacy);
    await writeRow(database, rest);
  }
  const token = (await secrets.getItemAsync(TOKEN_KEY)) ?? undefined;
  const refreshToken = await secrets.getItemAsync(REFRESH_KEY);
  return { ...rest, token, ...(refreshToken && { refreshToken }) };
}

export async function forgetSession(database, secrets) {
  await database.execAsync(SCHEMA);
  await secrets.deleteItemAsync(REFRESH_KEY);
  await secrets.deleteItemAsync(TOKEN_KEY);
  await database.runAsync("DELETE FROM sessions WHERE id = 1");
}
