# Rota progress

## Current state, 13 December 2026

- Built the Next.js 16 redesign in `site/` on branch `redesign/site`: sunrise scenery, brand assets, Better Auth with one-click guest demo, Drizzle/Postgres schema and migrations, Drive-like library with folders/views/undo, Schedule/Shifts/Availability/Offline sync pages backed by 15 real seeded runs, and a cited domain copilot with daily caps.
- Redesigned the Expo mobile app in `app/` to match `site/`'s sunrise light and dark palettes and added a Better Auth sign-in helper while keeping all 16 existing Expo tests green.
- Local gate passed: ESLint, TypeScript strict, 27 Vitest unit tests, production build, Playwright E2E + axe (0 serious/critical across all routes), Lighthouse 100 performance / 100 accessibility on `/`, and `./verify --fast`.
- Addressed all 6 findings from the Sol 6.1 review on draft PR #35.
- 11 acceptance tests remain pending by owner choice.
- Device testing on Android and iOS happens later with the owner through Expo Go.

## Next

- Await owner batch review of copy and screenshots on draft PR #35, then merge and release v0.2.0.
