# Rota | Offline shift scheduling

Cal and Dee can both claim the last shift offline. Both see **pending** until the server decides. The first valid claim wins. The other worker sees the rejection reason and can look for another shift.

[Sahil Regonda](https://github.com/Shmy1234) · [Walkthrough](docs/media/walkthrough.mp4) · [Captions](docs/media/walkthrough.srt) · [Credits](docs/media/walkthrough-credits.md) · [Specification](docs/spec.md) · [Architecture](docs/architecture.md)

![Manager schedule and sync activity](docs/images/schedule-desktop-dark.png)

## Clean setup

Use Node 26, Python 3.11 and PostgreSQL 18 binaries. Run from the repository root in Git Bash on Windows. Set `PG_BIN` if the binaries are outside the default PostgreSQL 18 directory. On Linux set `PG_BIN="$(pg_config --bindir)"` with `export`, run as a non-root user and substitute `.venv/bin` for `.venv/Scripts`.

```sh
npm ci
npm ci --prefix server/postgres
npm ci --prefix app
python -m venv .venv
source .venv/Scripts/activate
python -m pip install -r requirements-solver.txt
./verify --fast
npm run build
```

For a quick tour, run `npm run demo`. Sign in as Maya to generate and publish a schedule or open `#/demo` to step through a **simulated** disconnect. The Vite development server does not install the offline worker.

## Reproduce an offline reload

Install the optional test runner under ignored artifacts. The [browser check](scripts/check-offline.mjs) serves the production build on loopback with Fastify and temporary regular Chromium profiles. It starts an isolated PostgreSQL cluster with a fresh database for each scenario. No running API or shared database is needed.

```sh
npm install --prefix artifacts/browser --no-save playwright@1.66.1
node artifacts/browser/node_modules/playwright/cli.js install chromium
export ROTA_PLAYWRIGHT="$(node -p "require.resolve('./artifacts/browser/node_modules/playwright')")"
npm run build
node scripts/check-offline.mjs
```

**Measured on Windows, Chromium 161.0.8219.4.** At fc0ba70 the first reload failed with `ERR_INTERNET_DISCONNECTED`. With the worker installed, both browsers queued the same one-slot claim, reloaded with networking disabled and still showed one pending action each.

1. Cal reconnected. The test replaced the first success response with HTTP 503 after commit. A same-page retry recovered the confirmation.
2. Dee reconnected and saw `capacity_full`. Both schedules showed Cal. The server held one assignment and two log entries, the shift and the winning claim.
3. Signing out cleared the sibling tab and an offline reload showed the login screen. Switching accounts hid the previous rejection. Chromium reported no manifest or installability errors. The old shell worked offline until its last tab closed, then the new version loaded offline.

The [local save checks](scripts/check-saves.mjs) simulate a full browser store and delay writes with Web Locks. If an edit fails, keep the form open, restore storage access or free space without clearing Rota data, then repeat the action. Unsaved input lives only in the open form. A shift marked **saved locally** survives offline reload. The server merges it on sync. The pending count covers exclusive actions such as assignments and swap decisions.

The [claim and offer checks](scripts/check-forms.mjs) hold the account lock while switching screens. In one device session the same action on that shift stays disabled until the local write settles. Other shifts remain available. After a successful save, a claim waits for confirmation and an offer appears in open swaps. A fresh offer is then possible. Independent tabs can still submit separate actions.

If a selected **In return** shift disappears or you change recipients after selecting a shift, the form focuses the invalid field and announces the change. Choose another shift or explicitly choose **Nothing (give it away)** before sending. A new offer still starts as a giveaway.

If you lose the shift you are offering, the form closes and **My shifts** focuses a warning. Start a new offer from a confirmed shift. The [swap checks](scripts/check-returns.mjs) cover a sync write queued ahead of a save. Under the account lock, the browser checks that you still hold the offered shift in the latest saved schedule, even for a giveaway. For an exchange it also checks the recipient's return assignment. This cannot detect a remote change that has yet to reach the device or a change after validation. An offer can still reach the server after the assignment changes. The server checks the exchange when it is accepted.

If the schedule cannot reopen after a successful write, choose **Retry** to read the existing queue. Check the schedule before entering the same change again.

The [sibling tab checks](scripts/check-tabs.mjs) start with two login tabs in one profile. At c98af3c the surviving tab replaced Cal's pending operation with an empty queue. The ledger stayed at head 1. After the fix the same client and sequence produced one assignment and head 2, even after another sync. A separate test held a pull response while two tabs submitted claims. Both claims survived offline reload with distinct sequences and confirmed once each.

Cal's client mapping was also pointed at Dee's saved queue. Recovery refused the mismatch during a pull, on offline reload and on online Retry. Dee's data stayed unchanged. Missing and malformed records offered Sign out.

The [recovery checks](scripts/check-recovery.mjs) count operation POSTs during automatic and manual reconnect. They exercise a lower ledger head, a changed organization, a delayed login on either side of sign-out, damaged verdicts, missing client mappings and denied storage access.

For manual installation, run these commands in two clean Bash terminals after building. Keep the API in memory with the default local configuration. Open the loopback URL, use Chromium's install command, sign in online and let the first sync finish before disconnecting.

```sh
SEED_DEMO=1 HOST=127.0.0.1 TOKEN_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")" npm run serve
```

```sh
npm exec --workspace @rota/web -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

The automated check covers Chromium eligibility and offline navigation. OS installation, Expo airplane mode and physical devices remain unverified. The separate Next.js showcase in `site/` is outside this test.

[Conflict demo](docs/images/demo-conflict-dark.png) · [Mobile agenda](docs/images/schedule-mobile-dark.png)

## What survives a disconnect

- [The build](web/shell.mjs) hashes the worker and seven public files. [The worker](web/worker.js) installs the HTML, entry JS, CSS, favicon, manifest and two PNGs with integrity checks and omitted credentials. It skips APIs, authorization headers, query strings and the demo account chunk. Updates wait for controlled tabs to close.
- [The web client](web/src/useDevice.ts) uses the saved organization offline. [Replica validation](web/src/replicaData.ts) checks the actor, client, organization, queue and log before replay, including after an online Retry. An exclusive claim needs a confirmation sequence. A nonexclusive edit can be accepted before its log entry arrives. Once pulled, the entry must match the owner, client sequence, operation and clock.
- A staff change on the server (someone hired, removed or given new hours or roles) reaches the device on its next sync. The browser adopts the new roster in memory and saves it once the server history matches. A changed time zone, rest rule or role list is refused, as is a roster without the signed-in person. At cursor zero there is no history to compare.
- Before each push and pull the browser checks the organization and requires a head at least as high as the saved cursor and receipts. Every pull after cursor zero requests the cursor entry alongside up to 500 new entries (501 total, API maximum 1000). It compares and discards that overlap before applying the page, even with an empty queue. A mismatch leaves the last saved page or receipt intact. Restore the original server and choose Retry.
- The [continuity checks](scripts/check-continuity.mjs) cover replacement ledgers, pagination and a committed claim awaiting its pull. One matching entry cannot prove the earlier history. Cursor zero has no overlap. The organization read, ledger read and POST are separate requests. A server switch between them can still send a claim to the wrong ledger. Detecting a mismatch afterward cannot undo a committed write.
- If the first client mapping write throws, the browser removes only the empty replica just created under the account lock, provided its bytes are unchanged and the mapping is still absent. Retry after storage recovers. A crash between writes or unavailable storage during cleanup can still leave an orphan. Web Locks coordinate cooperating tabs only.
- [Signing out](web/src/useSession.ts) keeps each person's queue. A newer login supersedes earlier outstanding requests even after sign-out. If storage is blocked, allow site storage and retry. If a client mapping is missing while its replica survives, restore the original mapping from backup before retrying. The browser will not guess ownership or silently replace that queue.
- [Browser storage](web/src/browserReplica.ts) requires Web Locks on a secure origin or loopback. Each submit reads and appends under the account lock. Sync releases the lock for network calls and checks the session, mapping and original snapshot again before saving. A newer write wins. The next sync reads the durable queue and retries with the same operation IDs.
- Local storage is readable by same-origin scripts. Use a private profile. Clearing site data can destroy unsent edits. Offline logout cannot guarantee server revocation.
- [The replica](packages/sync/src/replica.js) saves operations before sync. The ledger deduplicates retries by client and sequence. Stale availability can make a local claim look possible, so the server rechecks capacity, qualifications, rest and hours before confirmation.

## Prior art and scheduling evidence

The [design](docs/spec.md) uses Kulkarni et al.'s hybrid logical clocks (2014) to order concurrent register edits. An escrow approach would reserve scarce capacity on particular devices. Rota keeps the last slot open to all disconnected workers at the cost of waiting for a server verdict. The scheduling model builds on OR-Tools employee scheduling examples with weekly limits, minimum rest and fixed work.

**One simulated cafe week, seed 3.** Greedy and CP-SAT each covered 56 slots on 42 shifts for 25 people. Greedy scored 26. CP-SAT reached the proven minimum of 10. Seven closes across eleven eligible staff force a spread of at least one. One avoid is fixed and at most three preferences can be met, giving the independent lower bound `10 * 1 + 3 * 1 - 3 = 10`. This selected week cannot predict average savings. See the [derivation](docs/cafe-week.md) and [recorded schedules](results/cafe-week.json).

```sh
node scripts/solver-benchmark.js
node --test scripts/solver-preferences.test.js scripts/solver-benchmark.test.js
./verify --full
```

Both gates start isolated PostgreSQL clusters and run Node acceptance tests and Expo Jest screens. Full verification reinstalls root dependencies and checks the branch against main. See [progress](PROGRESS.md) for run evidence.
