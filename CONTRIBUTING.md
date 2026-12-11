# Contributing to Windscreen

Thanks for helping. This guide is short on purpose: the tools enforce most of it, so if
`npm run check` passes you are most of the way there.

## Setup

```sh
nvm use          # Node 22.18+
npm ci           # never `npm install` in CI or for a review: it can change the lockfile
npm run check
```

## Guidelines we follow

| Guideline                                                                                                                                                                                        | Covers                         | Enforced by                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------- |
| [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/) Level 2 and [API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)  | Security controls              | Tests in `apps/api/test`, review against [SECURITY.md](SECURITY.md), CodeQL |
| [typescript-eslint strict type-checked](https://typescript-eslint.io/users/configs#strict-type-checked) and [eslint-plugin-security](https://github.com/eslint-community/eslint-plugin-security) | Code style and unsafe patterns | `npm run lint` (zero warnings) in CI                                        |
| [Prettier](https://prettier.io/)                                                                                                                                                                 | Formatting                     | `npm run format:check` in CI                                                |
| [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/)                                                                                                                       | Commit messages                | Review                                                                      |
| [Twelve-Factor App](https://12factor.net/)                                                                                                                                                       | Config, secrets, processes     | `apps/api/src/config/env.ts` refuses bad config                             |
| [RFC 9457 problem details](https://www.rfc-editor.org/rfc/rfc9457)                                                                                                                               | Error responses                | `http/plugins/error-handler.ts`, tests                                      |
| [GTFS Schedule](https://gtfs.org/schedule/reference/)                                                                                                                                            | Bus data format                | `npm run gtfs:validate` in CI                                               |
| [Architecture decision records](https://adr.github.io/)                                                                                                                                          | Design choices                 | `docs/adr/`, review                                                         |

## Where code goes

`apps/api` is planned and not in the repository yet; the rows below describe where it will live.

| You are changing...                  | Put it in                                |
| ------------------------------------ | ---------------------------------------- |
| A fare, a rule, a policy, matching   | `packages/domain/src/<area>/`            |
| An endpoint, its request or response | `apps/api/src/modules/<feature>/`        |
| Something every request goes through | `apps/api/src/http/plugins/`             |
| Database, Google, file reading       | `apps/api/src/infra/`                    |
| Wiring things together               | `apps/api/src/container.ts` only         |
| Bus routes, zones, fares             | `data/gtfs/` plus a line in `SOURCES.md` |

Each API feature module has the same four files:

```
<feature>.routes.ts      HTTP only: schema, auth guard, call the service, present the result
<feature>.schemas.ts     Zod request and response contracts, and presenters
<feature>.service.ts     The use case: calls the domain, the repository and the audit log
<feature>.repository.ts  SQL through Drizzle, behind an interface the service depends on
```

Rules that keep this layout honest:

- The domain package does no I/O and imports nothing from `apps/`.
- Routes never touch the database. Services never touch `request` or `reply`.
- Money is integer cents (`Money`). Never use floating-point amounts.
- Business failures return a `Result` or throw a `DomainError` with a code. The error handler
  maps codes to HTTP statuses in one place.
- Configuration comes from the environment through `apps/api/src/config/env.ts`, and nowhere
  else.

## Code standards

- **TypeScript** in strict mode with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`. No `any`, no `!` non-null assertions, no enums or parameter
  properties (Node's type stripping does not support them).
- **ESLint** with `typescript-eslint` strict type-checked rules and `eslint-plugin-security`.
  Zero warnings are allowed. If you disable a rule on a line, say why in the same comment.
- **Prettier** formats everything. Don't argue with it.
- **Names** say what a thing is in rider terms (`fare`, `zone`, `terminal`), not in framework
  terms.
- **Comments** explain why, not what. Link the rule, ADR or source behind a non-obvious choice.

## Tests

- Vitest. Domain tests are plain unit tests. API tests build the real app with an in-memory
  Postgres (PGlite) and locally signed tokens, then call it with `app.inject`.
- Every bug fix comes with a test that failed before the fix.
- Every new endpoint has tests for: the happy path, a validation failure, and the auth guard.
- Coverage thresholds are enforced in `vitest.config.ts`. Don't lower them to get a change in.

## Commits and pull requests

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/):
  `feat(api): add hourly quotes`, `fix(domain): round per-km up to the tenth`,
  `docs: explain zone colours`. Use `!` or a `BREAKING CHANGE:` footer for breaking changes.
- One topic per pull request. Open it as a draft, fill in the template, and mark it ready once
  CI is green.
- `main` is protected: changes land only through a reviewed pull request with passing checks.
- New dependencies need a reason in the pull request description. Pin exact versions (`.npmrc`
  does this) and check `npm audit` stays clean.
- A significant design choice gets an ADR in `docs/adr/` (copy the newest one as a template).
