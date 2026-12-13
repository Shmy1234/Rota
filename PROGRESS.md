# Rota progress

## Current state, 13 December 2026

- Released v0.1.1. CI is green on `main`, with no open issues or pull requests.
- Run `./verify --fast` before each commit and `./verify --full` before a pull request.
- Measured results and known limits are in README.md.
- 11 acceptance tests are still pending, at the owner's choice. They pass with `--runxfail`.
- The Expo app has not been tested on a device. The moderate Expo advisories can only be fixed by downgrading.
- Older session notes were removed to keep this file short. Read them with `git log -p -- PROGRESS.md`.

## Next

- The owner-approved redesign: a Next.js site in `site/` with auth, a library, a domain AI copilot and scenery, plus a desktop app or mobile app where planned. Work happens on branch `redesign/site`.
