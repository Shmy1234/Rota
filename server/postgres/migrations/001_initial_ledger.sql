CREATE TABLE IF NOT EXISTS rota_clients (
  client_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rota_outcomes (
  client_id TEXT NOT NULL,
  client_seq INTEGER NOT NULL,
  data JSONB NOT NULL,
  PRIMARY KEY (client_id, client_seq)
);

CREATE TABLE IF NOT EXISTS rota_log (
  seq BIGINT PRIMARY KEY,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS rota_sessions (
  digest TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  deadline BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS rota_sessions_deadline ON rota_sessions(deadline);
