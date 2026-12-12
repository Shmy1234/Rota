# Rota v3 Design Specification

## Scope and functionality matrix

| Capability | Status | Notes |
|---|---|---|
| Local-first replica log (`localStorage`), HLC merge, idempotent sync | Existing | Unchanged in `@rota/core`, `@rota/sync`, and `web/src/device.ts` |
| Weekly schedule grid, role/open filters, coverage summary, keyboard nav | Presentation redesign | Hairline ledger grid, coverage bar, mobile 7-day jump bar |
| Staff claim, preferences, swap proposal/response, multi-window availability | Presentation redesign | Clearer hierarchy, framed ruled lists, full-width mobile claim targets |
| Manager create-shift modal, assign/unassign, cancel confirmation | Presentation redesign | Accessible dialog, quiet cancel trigger with explicit confirmation |
| Workspace sync bar and Sync activity rail | Presentation redesign | Promoted persistent sync bar with demo offline toggle and `#clientSeq` pending rail |
| Two-phone last-slot conflict demo (`#/demo`) | Presentation redesign | Equal-height side-by-side phones, bottom-anchored server verdict banners |
| OR-Tools schedule generation and publish | Explicitly future (Milestone 2) | Not rendered as actionable controls; 10 acceptance tests remain expected failures |
| PostgreSQL durable ledger store and `server/src/cli.js reset` | Explicitly future | 11 server acceptance tests remain expected failures |
| Expo native mobile app | Explicitly future (Milestone 3) | Web app uses `localStorage`, not SQLite |

## Visual treatment comparison (seeded schedule at 1440 px)

Three distinct visual directions were rendered on the same seeded cafe schedule (Week of Mon 14 Dec, 35/56 slots filled, 21 open) in real Chrome:

1. **Paper roster (light editorial):** warm paper canvas (`#f6f4ef`), ivory card surface (`#fffcf6`), emerald brand (`#176a4c`), serif display heading (`Georgia`), hairline 7-column ledger table, borderless flat activity rail.
2. **Night ledger (dark editorial):** warm charcoal canvas (`#20221e`), dark olive-slate surfaces (`#292c26` / `#33372f`), sage brand (`#a9d4b7`), hairline grid, compact numeric hierarchy.
3. **Role blocks (tinted cards):** warm sand canvas (`#f5f1e8`), rust accent (`#8e4826`), full-card background tints per role (sage for barista, blush for cashier, sand for opener).

### Decision rubric and choice

| Criterion | Paper roster / Night ledger | Role blocks |
|---|---|---|
| Status clarity (pending amber vs confirmed green vs rejected red) | High: neutral surfaces let amber pending ghosts and green confirmed state stand out immediately | Lower: full-card role tints compete with pending amber and error surfaces |
| Recruiter and operator scan speed | High: crisp 1 px ruled grid, bold tabular coverage numbers, serif week heading | Medium: separated colored cards add visual noise across 42 weekly shifts |
| Dark/light theme parity | High: warm paper light and warm charcoal dark share one semantic token map | Lower: pastel card fills degrade in dark mode |

**Selected direction:** unify **Paper roster** (light) and **Night ledger** (dark) into a single editorial ledger system. Roles are encoded by a 3 px left edge stripe and a 6 px square role swatch rather than full-card fills, reserving background tints strictly for sync states (`pending`, `offline`, `confirmed`, `rejected`).

## Semantic token map

Tokens live in `web/src/tokens.css` with sRGB hex defaults and OKLCH overrides for brand tokens under `@supports (color: oklch(0% 0 0))`:

- **Surfaces:** `--canvas`, `--surface`, `--surface-raised`, `--surface-inset`, `--overlay`
- **Ink:** `--text`, `--text-secondary`, `--text-muted`
- **Borders and focus:** `--border`, `--border-strong`, `--focus-ring`
- **Brand:** `--brand`, `--on-brand`, `--brand-hover`, `--brand-subtle`
- **Semantic states:** `--success` / `--success-surface`, `--warning` / `--warning-surface`, `--danger` / `--danger-surface` / `--danger-action` / `--on-danger`, `--info`, `--offline` / `--offline-surface`
- **Role accents (separate from status):** `--role-barista`, `--role-cashier`, `--role-opener`

Never show green for pending offline actions. Pending assignments use `--warning` / `--warning-surface` with a dashed border and a rotated diamond marker; offline mode uses `--offline` / `--offline-surface` with a hollow ring marker; confirmed server verdicts use `--success` / `--success-surface`.

## Layout, typography, motion, and accessibility

- **Typography:** serif display headings (`clamp(2.2rem, 1.4rem + 2.5vw, 3.4rem)`, tight `-0.045em` tracking), sans body (`1rem / 1.52`, `tabular-nums`), monospace for time ranges, capacities, sequence numbers, and rejection codes.
- **Responsive breakpoints:** 1440 px desktop (7-column ledger + 222 px right activity rail), <= 1159 px tablet (3-column grid, activity rail stacked below), <= 800 px compact (2-column grid + 7-day jump strip), <= 540 px mobile (single-column bordered day cards, 44 px minimum touch targets, full-width Claim button).
- **Motion:** scoped exclusively inside `@media (prefers-reduced-motion: no-preference)`: 140 ms button/tab color transitions, subtle 0.98 active press scale, 240 ms coverage/progress bar fill transitions, 180 ms modal/verdict fade-up, 220 ms phone border color transition on server verdict. No animation on repeated grid arrow-key navigation; instant fallback under `prefers-reduced-motion: reduce`.
- **Keyboard and landmarks:** skip link focusing `#main-content`, semantic `<header>`, `<nav>`, `<main>`, `<aside>`, `<section>`, `<article>` landmarks, Arrow/Home/End schedule grid navigation, `[`/`]` week shortcuts, focus-trapped `NewShift` modal with Escape restore, and forced-colors borders.
