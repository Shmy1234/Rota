# Rota mobile design spec

## Decision
Rota gets a native companion, not a full app yet. Offline claiming is a real phone workflow: staff check and claim shifts away from a desk, often with poor signal. Managers keep the web schedule, which already handles the dense week view.

The spec (FR-30, architecture table) puts an Expo app in `app/` with a SQLite replica store. This branch ships the first verified slice of that app: the claim workflow core and its SQLite store, tested in CI on Linux with no device. The Expo screens are not built yet and nothing in the README claims they are.

## What is built (`app/src`)
- `replicaStore.js`: a replica store over the `expo-sqlite` async API (`execAsync`, `getFirstAsync`, `runAsync`), one row per server and person. The test drives it through `node:sqlite` with the same call shape.
- `companion.js`: opens the `@rota/sync` replica from the cached copy, so the schedule and queued claims survive an app restart. `read()` returns four separate lists: open, pending, confirmed and rejected. A pending claim is never in the confirmed list, and it leaves the open list so it cannot be claimed twice. `sync()` reports which claims the server confirmed in that round, the only trigger allowed for a success haptic.
- `app/test/companion.test.js`: two phones claim the last slot offline (one taps twice), one phone restarts, both sync. Exactly one is confirmed, the other gets `capacity_full`, and the rejection survives another restart.

## Missing capabilities
- Expo screens, navigation and the HTTP sign-in flow (the transport is `httpTransport` from `@rota/sync`, unchanged).
- Android emulator job in CI (FR-30). Until it exists, only the device-free tests run.
- Secure token storage. The plan is to keep the token in memory and require sign-in after restart, while the cached schedule and queue stay readable.
- Swaps and availability. Only claiming is in scope for the first workflow.

## Layouts
### Compact (phones, under 600 dp)
- Top: name, connection line ("Online", "Offline", "Can't reach server") and a visible offline banner when not online.
- One scrolling list grouped by date: open shifts with a full-width "Claim" button (48 dp minimum).
- "Waiting for server" section in amber with the queued action number. Text says "Pending", never "Confirmed".
- "Confirmed" section in green, filled only from the server-confirmed view.
- "Rejected" section with the reason in words and the code, plus the next action: "See open shifts".
- Bottom: "Sync now" button and a switch labeled "Simulate offline (demo)". The switch only holds back the transport; it never fakes a server answer.

### Medium (600 to 839 dp)
- Two panes: open shifts on the left, my claims (pending, confirmed, rejected) on the right. Selection is kept on rotation.

### Expanded (840 dp and up)
- Same two panes with a wider claims pane that shows the queued action number and the server sequence number once known.

## States
| State | Shown as | Source |
|---|---|---|
| Open | Neutral card with Claim | confirmed view, capacity not full |
| Pending | Amber, "Pending", queued action number | local operation log |
| Confirmed | Green, "Confirmed" | server verdict pulled into the replica |
| Rejected | Red, "Rejected" with reason | server verdict |
| Offline | Hollow dot and banner | failed transport or demo switch |

## Accessibility
- Every status is a word plus an icon, never color alone. Lists are real lists with headings per date.
- Claim buttons carry the shift role, day and time in their accessible label.
- Dynamic type and screen reader order follow the visual order. No gesture-only actions.
- Haptics are optional and fire only on a server-confirmed claim, never on queueing.
