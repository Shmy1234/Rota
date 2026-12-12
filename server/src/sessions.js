import { DatabaseSync } from "node:sqlite";

export const SESSION_SCHEMA = `
CREATE TABLE IF NOT EXISTS rota_sessions (
  digest TEXT PRIMARY KEY, person_id TEXT NOT NULL, deadline BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS rota_sessions_deadline ON rota_sessions(deadline);
`;

export function sessionQueries(query) {
  return Object.freeze({
    async create(key, personId, deadline, now) {
      await query("DELETE FROM rota_sessions WHERE deadline <= ?", [now]);
      await query("INSERT INTO rota_sessions (digest, person_id, deadline) VALUES (?, ?, ?)",
        [key, personId, deadline]);
    },
    rotate(key, next, now) {
      return query(`UPDATE rota_sessions SET digest = ? WHERE digest = ? AND deadline > ?
        RETURNING person_id, deadline`, [next, key, now]);
    },
    revoke(key) {
      return query("DELETE FROM rota_sessions WHERE digest = ?", [key]);
    },
  });
}

export function sqliteSessions(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL;" + SESSION_SCHEMA);
  const sessions = sessionQueries((sql, params) => db.prepare(sql).get(...params));
  return { sessions, close: () => db.close() };
}
