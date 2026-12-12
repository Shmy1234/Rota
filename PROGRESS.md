# PROGRESS (rewrite each session; newest state only)

## Current goal
Design v5 on `design/v5`: sunrise cafe palette on warm paper, mobile-first agenda, `#/results` kept.

## Delivered
- One fixed light palette; theme toggle and prefers-color-scheme switching removed.
- Staff land on My shifts as a dated agenda; new `#/available` and `#/pending` routes.
- 390 px bottom navigation with Shifts, Pending and More.
- Claim and swap open a confirmation sheet with the slot count, overlap and availability warnings; duplicate taps guarded, focus returns to the shift.
- Two-phone demo shows both phones side by side with a stage list on desktop and a phone switcher on mobile.
- Screenshots at 1440 and 390 in `docs/images/`.

## Verification
- `npm test`: 161 passing. `npm run build`: pass. `./verify --fast`: pass.
- `scripts/check-demo.cjs`: both reconnection orders pass. `scripts/check-a11y.cjs`: 28 checks, 0 with axe violations or overflow.

## Remaining limitations
- `app/` has no React Native or Expo dependencies, so no native screens were added.
- PostgreSQL store and solver remain unbuilt.
