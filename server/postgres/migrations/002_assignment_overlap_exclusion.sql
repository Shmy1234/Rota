CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS rota_shifts (
  id TEXT PRIMARY KEY,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS rota_swaps (
  id TEXT PRIMARY KEY,
  from_person_id TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  to_person_id TEXT NOT NULL,
  counter_shift_id TEXT
);

CREATE TABLE IF NOT EXISTS rota_assignments (
  shift_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (shift_id, person_id),
  CHECK (ends_at > starts_at),
  EXCLUDE USING gist (person_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
);
