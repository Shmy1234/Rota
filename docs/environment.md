# Rota: environment

## Toolchains
Installed by `.devcontainer/devcontainer.json` and `.devcontainer/post-create.sh`: node, python, postgres. Python 3.11 is always present because `./verify` and the guard need it.

## Start
1. Open the repository in a GitHub Codespace (Code, Codespaces, Create) or any devcontainer host. The free monthly Codespaces quota covers a 2-core machine.
2. The post-create step installs the toolchains, creates `.venv`, installs pinned dependencies once manifests exist, and copies `.env.example` to `.env`.
3. Install the nested npm and solver dependencies listed in README.md, set PG_BIN and run `./verify --fast`.

Local development on the laptop is optional; CI and the devcontainer are the reference environments.

## Variables
Every deploy-varying setting comes from these variables. Real values go in the git-ignored `.env` or in Codespaces/GitHub secrets, never in the repository. The application validates them at startup into one typed configuration object.

| Name | Status | Example | Purpose |
|---|---|---|---|
| `APP_ENV` | required | `development` | Select the execution environment. |
| `LOG_LEVEL` | required | `info` | Control synchronization and scheduling diagnostics. |
| `RANDOM_SEED` | required | `1234` | Reproduce offline histories and optimization experiments. |
| `DATABASE_URL` | required | `postgresql://postgres:postgres@localhost:5432/rota` | Connect to the canonical PostgreSQL schedule. |
| `TEST_DATABASE_URL` | optional (tests) | `postgresql://postgres:postgres@localhost:5432/rota_test` | The local test runner overrides this with a new isolated cluster. |
| `DATA_FILE` | optional | `data/rota.sqlite` | Durable ledger. A `.sqlite` path uses the SQLite store (WAL, synchronous FULL); any other path uses the fsynced NDJSON journal; unset keeps memory only. |
| `LEDGER_STORE` | optional | `file` | `postgres` keeps the ledger in `DATABASE_URL` (install `server/postgres` with `npm ci --prefix server/postgres`); `file` uses `DATA_FILE` or memory. |
| `ACCEPTANCE_RUN_PENDING` | optional (tests) | `0` | `1` is set automatically by npm test. |
| `PG_BIN` | tests | `/usr/lib/postgresql/18/bin` | Path to PostgreSQL tools. |
| `SOLVER_PYTHON` | optional | `.venv/bin/python` | Python interpreter for the solver process. |
| `TOKEN_SECRET` | required for server | private | At least 32 bytes, supplied by the operator. |
