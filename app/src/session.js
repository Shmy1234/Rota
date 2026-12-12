const SCHEMA = "CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)";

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
  return { baseUrl, token: login.token, personId: login.person.id, org };
}

export async function loadSession(database) {
  await database.execAsync(SCHEMA);
  const row = await database.getFirstAsync("SELECT data FROM sessions WHERE id = 1");
  return row ? JSON.parse(row.data) : undefined;
}

export async function saveSession(database, session) {
  await database.execAsync(SCHEMA);
  await database.runAsync("INSERT INTO sessions (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
    JSON.stringify(session));
}

export async function forgetSession(database) {
  await database.execAsync(SCHEMA);
  await database.runAsync("DELETE FROM sessions WHERE id = 1");
}
