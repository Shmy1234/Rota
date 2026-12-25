# Rota progress

## December 25, 2026

- At e54af45 any roster difference closed a saved schedule. Adding one employee or changing one person's weekly limit gave Wrong organization, and Retry could not recover it. Unsent operations stayed on the device.
- The [replica check](web/src/replicaData.ts) now adopts a changed people list when time zone, rest rule and role list match and the signed-in person remains. The browser saves the new roster only after the cursor entry matches the server ledger. A changed rest rule and a replacement ledger are still refused.
- The [roster scenario](scripts/check-recovery.mjs) changes staff while one claim waits offline and again while the page is open. The claim posted once and confirmed at head 2, and the new roster survived offline reload. All 30 browser scenarios and 19 web tests passed.

## December 22, 2026

- #56 started at f7ea686. Baseline fast 20261222T091750Z passed 234 Node and 5 Jest tests. The [exchange check](scripts/check-returns.mjs) saw one obsolete warning after the manager restored the same shift at sequence 8. Opening the next offer had hidden that failure.
- My shifts keeps the withdrawn shift's ID so only its reassignment clears the warning during synchronization. The regression checks the restored screen before any click. The old dialog stays closed and the queue stays empty until the user starts a new offer.

## Earlier on December 22

- #54 started at 1d2ce27. Unchanged fast 20261222T083958Z passed 234 Node and 5 Jest tests. Chromium 161.0.8219.4 queued an exchange after local removal and a giveaway after cancellation at observed sequence 7. PostgreSQL stored the obsolete exchange open at head 8.
- The [swap regressions](scripts/check-returns.mjs) hold the account lock until sync queues its write. The browser now checks both applicable assignments before appending. Loss of the offered shift closes the form and focuses a warning. Choosing a recipient again focuses an invalid return selection.
- The invalid saves queued nothing at head 7. After reassignment at 8, offline reload kept client sequence 1 and PostgreSQL recorded one outcome and one exchange at head 9. A removal still unseen at submission can leave an open offer. The production build and 31 focused tests passed. All frozen non-timing cafe fields matched. Final gates and browser evidence belong in the PR and local handoff.

## Earlier on December 22

- #52 started at 82e45bb. Unchanged fast 20261222T080035Z passed 234 Node and 5 Jest tests. Chromium 161.0.8219.4 displayed a giveaway after Dee lost early. Enter queued early and PostgreSQL stored the open exchange. Both new cases queued the stale shift at observed sequence 7 before the fix.
- The [return shift regressions](scripts/check-returns.mjs) exercise keyboard and form submission, recipient changes, focus, storage failure and retry. A lost selection requires an explicit choice. The browser checks the saved local assignment again under the account lock. Remote changes outside that snapshot remain possible.
- Invalid attempts queued nothing. After offline reload, the replacement shift and the intentional giveaway each reconciled once at head 8 with one SQL outcome and one matching swap. The production build and 31 focused tests passed. All frozen non-timing cafe fields matched. Final gate evidence belongs in the PR and local handoff.

## Earlier on December 22

- #50 started at 819804c. Unchanged fast 20261222T070456Z passed 234 Node and 5 Jest tests. With the account lock held in offline Chromium 161.0.8219.4, leaving and reopening the form queued two claims or two offers. One claim confirmed and one was rejected.
- [Pending form checks](scripts/check-forms.mjs) cover quota errors, retry, navigation, independent shifts, focus and account changes. Claims and offers share the existing device save registry with separate keys per action and shift. A locally saved claim waits for the server. A saved offer appears in open swaps and allows a new offer.
- Each retry survived offline reload with one operation. Reconnect preserved its client and sequence. PostgreSQL recorded one outcome and one assignment at head 2 for the claim, or one outcome and one swap at head 3 for the offer. The production build and 31 focused tests passed. All frozen non-timing cafe fields matched. Final gate evidence belongs in the PR and local handoff.

## Earlier on December 22

- #48 started at 63b0930. Unchanged fast 20261222T060603Z passed 234 Node and 5 Jest tests. In Chromium 161.0.8219.4 a quota error closed Maya's dialog with a creation notice and an unhandled rejection. The replica was unchanged after offline reload and PostgreSQL stayed at head 1.
- The [save regressions](scripts/check-saves.mjs) exercise failed and delayed writes. The UI waits for local persistence, preserves failed edits for retry and prevents duplicate submissions. Maya's retry saved one three-person shift. Offline reload kept its client and sequence and sync advanced the ledger to head 2. A failed read after a successful append recovered the same queue.
- The production build and 31 focused tests passed. The simulated cafe week matched every frozen non-timing field. Unsaved drafts do not survive leaving the form. Final gate evidence belongs in the PR and local handoff.

## Earlier on December 22

- #47 on PR #44 started at 3222da7. Unchanged fast 20261222T051323Z passed 234 Node and 5 Jest tests. Chromium 161.0.8219.4 saved a mixed history at cursor 3 and sent one claim to the replacement PostgreSQL ledger at sequence 4. A one-shot mapping quota error left an empty replica that blocked Retry and fresh login.
- The [browser regressions](scripts/check-continuity.mjs) check each page boundary, including pulls with no pending work. The replacement received zero operation POSTs. The original ledger confirmed Cal once at sequence 3. Failed initialization now rolls back only the unchanged empty record while the mapping is absent. Retry and a sibling open recovered together.
- The production build and 31 focused tests passed. All frozen non-timing fields matched the simulated cafe result. A matching cursor entry cannot prove earlier history or prevent replacement before POST. See [browser limits](README.md). Final gate evidence belongs in PR #44 and the local handoff.

## December 21, 2026

- #46 on PR #44 started at fa47c91. Unchanged fast 20261222T034102Z passed 232 Node and 5 Jest tests. Chromium 161.0.8219.4 submitted a claim at cursor 2 to a replacement ledger at head 1. Changing rest from 600 to 605 minutes also let a claim through. A delayed login undid sibling sign-out. Malformed verdicts hid pending work or crashed rendering, a missing mapping stranded the original queue and denied storage left a blank page.
- [Reconnect and session checks](scripts/check-recovery.mjs) exercise automatic and manual sync, both login completion orders and storage recovery. Every batch checks the live organization, head and last pulled entry. Refusal preserves the queue. Reopening requires the original mapping when its replica survives. A blocked browser can retry after storage access returns.
- Browser checks use temporary profiles and disposable PostgreSQL. The server has no atomic ledger identity check. A replacement between validation and POST remains possible. The simulated cafe week matched every frozen non-timing field, including 56 slots, greedy 26, optimum and bound 10, and an infeasible shortage. Final evidence belongs in PR #44 and the local handoff.

## Earlier on December 21

- #45 on PR #44 started at c98af3c. The unchanged fast run 20261222T021804Z passed 230 Node and 5 Jest tests. In Chromium 161.0.8219.4 the last surviving tab erased Cal's queued claim. PostgreSQL stayed at head 1 with no assignment. Online Retry opened a mismatched workspace after offline refusal, and recovery lacked Sign out.
- The [browser checks](scripts/check-tabs.mjs) now verify one confirmation at head 2 with the original client and sequence. A delayed pull overlapped two submissions. Both survived reload and confirmed at head 4. A live mapping change, offline reload and online Retry refused another actor's replica. Missing and malformed replicas offered sign-out without clearing other accounts.
- Per-account Web Locks serialize appends. Each sync save checks the session and compares the durable snapshot under the lock. The browser requires Web Locks and local storage. Recovery preserves queued data when ownership is uncertain. No OS install, simulator or physical device evidence. Final gate summaries belong in the PR and local handoff.

## Earlier on December 21

- #43 at fc0ba70 passed the unchanged fast gate (20261222T004229Z). Two real Chromium profiles queued the last slot offline. Reload failed with ERR_INTERNET_DISCONNECTED.
- At 51ed4d9 the production shell and signed-in replica both reopened offline. In Chromium 161.0.8219.4 a post-commit HTTP 503 left Cal pending. Retrying in the same page recovered the confirmation. Dee received capacity_full. Both views agreed with the ledger, one assignment and head 2.
- The [browser regression](scripts/check-offline.mjs) passed installability, seven-file cache inspection, request exclusions, sibling sign-out, account switch and a waiting update. See [clean setup](README.md). No OS installation, simulator or physical device evidence.
- Implementation fast 20261222T010018Z and baseline each passed 230 Node and 5 Jest tests with zero skips or cancellations. Final revision evidence belongs in the PR and local handoff.

## Earlier work

- Issue #40 reproduced four incorrect successes at b585ae7. Both Python and Python with -S accepted an unknown mark followed by neutral and null followed by prefer. The unchanged fast baseline passed 219 Node and 5 Jest tests.
- The solver validates each mark before storing it. Invalid rows in either order exit 2 with empty stdout and an invalid_problem error on stderr. The last valid mark still wins and neutral clears scoring.
- All 14 focused tests passed. Every non-timing field matched the frozen cafe week, including both 56-slot schedules, objectives 26 and 10, and the infeasible shortage.

- Issue #42 reproduced a 10-second cancellation on Windows and Ubuntu 24.04 with Node 26.13.1. The unchanged Windows fast run passed 217 Node and 5 Jest tests. A chunked POST left open one byte past 3 MiB exposed the missing bytes when the five-second timer was frozen.
- Fastify reads the entire chunk that crosses 1 MiB. The server now counts its excess toward the 2 MiB discard budget. All six upload tests passed on both systems, including completion at exactly 3 MiB, closure one byte over and a successful follow-up request. The isolated Windows PostgreSQL refusal and recovery case passed. Fresh hosted CI and review remain pending.

- Issue #41 fixes an intermittent connection reset when Fastify rejects a declared oversized body before the upload finishes. A split 1.1 MB POST reproduced the reset at 96c17cf even though the unchanged fast run passed 213 Node and 5 Jest tests.
- The 1 MiB parser limit and 500-operation limit remain unchanged. The server discards up to 2 MiB after rejection for at most five seconds. Excessive lengths, exhausted budgets and stalls close the connection. Aborts release the timer and listeners.
- Four HTTP regressions passed, including chunked delivery and cancellation. The original malformed and oversized batch case passed on isolated PostgreSQL. All four refusals left the ledger head at zero and the next valid write advanced it to one.

- Issue #38 adds a [reproducible cafe benchmark](docs/cafe-week.md) using the existing optimizer. Greedy scored 26 and CP-SAT reached the independent lower bound of 10. Both filled all 56 slots. CP-SAT also proved a two-person shift with one available worker infeasible.
- The optimizer and fallback now handle neutral and invalid preference marks consistently. The external result schema is unchanged.
- After installing missing local dependencies, the unchanged baseline passed 210 Node tests and 5 Jest tests. The integration runner enables pending acceptance cases. No skips or expected failures were reported.
- Review the benchmark evidence and regression tests before merge. Device testing remains separate.
