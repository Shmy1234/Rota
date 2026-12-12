const SCHEMA = "CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)";
const TOKEN_KEY = "rota.session.token";
const EXPIRY_MARGIN_MS = 60_000;

async function call(fetch, url, init) {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? `http_${response.status}`);
  return body;
}

export async function signIn({ baseUrl, username, password, fetch }) {
  const url = (path) => new URL(path, baseUrl).toString();
  const login = await call(fetch, url("/v1/auth/login"), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }),
  });
  const { org } = await call(fetch, url("/v1/org"), { headers: { authorization: `Bearer ${login.token}` } });
  return { baseUrl, token: login.token, personId: login.person.id, expiresAt: login.expiresAt, org };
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

export async function saveSession(database, secrets, { token, ...rest }) {
  await database.execAsync(SCHEMA);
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
  return { ...rest, token };
}

export async function forgetSession(database, secrets) {
  await database.execAsync(SCHEMA);
  await secrets.deleteItemAsync(TOKEN_KEY);
  await database.runAsync("DELETE FROM sessions WHERE id = 1");
}
