# Video notes

A walkthrough path that shows only working, measured behaviour.

## Setup
1. `npm install`, then `npm run demo`. The API seeds a cafe week (42 shifts next week, 35 slots pre-assigned) and Vite opens the app.
2. Open `#/demo` in a second tab before recording, so the scene is set up.

## Path
1. **Problem (login page).** Staff claim shifts on phones with poor signal. A claim made offline cannot be a promise, because someone else may take the same slot.
2. **Schedule.** Sign in as Maya (manager). Show the week grid, an open slot, and the sync strip. Select "Simulate offline", assign someone, and point at the amber pending count: the action is queued, not confirmed. Go online and it settles.
3. **Two-phone demo (`#/demo`).** Read the label: actual trace, simulated offline connection. Use Step, one beat at a time:
   - Open shift: both replicas pulled the same shift from the server.
   - Offline, then Claims queued: both phones show Pending; the confirmed slot is still open.
   - First server verdict: the phone that reconnects first is confirmed; the other still says Pending.
   - Reconciled: the second phone gets `capacity_full` and both show the same holder.
4. **Order matters, clocks do not.** Reset, set "Reconnect first" to Dee, press Play. Dee now wins.
5. **How it works.** Select Results in the app (`#/results`). Follow the visual summary: pending offline claims, one ledger and one total order, server verdicts, then converged replicas.
6. **Results (`#/results`).** Stay in the app. Show the evidence cards and say the labels out loud: the 200 histories are simulated (seeded, in-memory ledger); test counts and HTTP race checks are measured. Point out the expected-failure tests and the scope below each result. These are recorded README results, not a live test run.

## Do not claim
- No schedule solver, no PostgreSQL store and no native app exist yet. `app/` is a tested claim-workflow core, not an app.
- Offline in the demo is simulated by holding back the transport; the server and its verdicts are real.
- Demo passwords are fixtures shown on the login page, not production auth.
