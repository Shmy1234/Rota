# JavaScript

Used by: Rota (primary: React Native/Expo client and Node server); DropQueue, CatalogLift (supporting).

## Position
Plain JavaScript loses static types, and JSDoc type annotations are comments, which the no-comments rule forbids. Therefore:

- New modules are TypeScript (see `typescript.md`) unless the platform requires JavaScript.
- Where JavaScript is required, correctness comes from runtime schema validation at every boundary, strict lint rules and tests, not from JSDoc.

## Toolchain
| Purpose | Tool | Setting |
|---|---|---|
| Runtime | Node.js LTS | ES modules, `"type": "module"` |
| Packages | npm with committed `package-lock.json` | `npm ci` in CI |
| Format | Prettier | `printWidth` 100 |
| Lint | ESLint flat config, `eslint:recommended` plus `complexity` 10, `max-lines-per-function` 40, `max-params` 4, `no-implicit-globals`, `prefer-const`, `eqeqeq` | errors, not warnings |
| Types | `tsc --noEmit --allowJs --checkJs` on the project for inference-only checking | catches typos and wrong arity without annotations |
| Tests | Vitest (or Jest where Expo requires it) | |
| Property tests | fast-check | |
| End to end | Playwright (web), Expo tooling for mobile | |

`package.json` scripts `verify` expects: `format:check`, `lint`, `typecheck`, `test`.

## Design idioms
- Same architecture as TypeScript: ports and adapters, one composition root, pure core.
- Freeze value objects (`Object.freeze`) and never mutate arguments.
- Validate every external input (HTTP, storage, sync messages) with a schema before it enters the core.
- Offline-first code (Rota): operations are immutable log entries with IDs and logical timestamps; merge functions are pure and property-tested.

## Avoid
`var`, `==`, implicit globals, prototype mutation, `eval`, `new Function`, floating promises, comments and JSDoc.

## Sources
ECMAScript specification, Node.js docs, ESLint rules reference, TypeScript `checkJs` docs.
