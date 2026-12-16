# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on this
repository (Security tab, "Report a vulnerability"). Include the affected endpoint or file, the
steps to reproduce and the impact you expect. You will get an answer within 7 days.

Only the latest `main` is supported while the project is pre-1.0.

## Standards we follow

| Standard                                                                                             | How we use it                                                         |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/), Level 2 | Target for the API. Chapters are cited in code comments (`ASVS V16`). |
| [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)        | Checklist for every endpoint, mapped below.                           |
| [Twelve-Factor App](https://12factor.net/)                                                           | Configuration and secrets come from the environment only.             |
| [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)                                                   | Every error is a `problem+json` document with no internals.           |

## Threat model

**What we protect**

1. Riders' and drivers' personal details: names and phone numbers for "book for someone",
   plate numbers, vehicle, registration and insurance details in driver applications.
2. The integrity of driver approval: only staff can approve a driver, and every decision is
   recorded.
3. Fare integrity: a quote is computed on the server from configured rates. Clients cannot set a
   price, a commission or a tier.
4. The Google Maps key and the bill behind it.
5. Availability of trip search, which is public and the easiest thing to abuse.
6. Driver documents (licence, registration, insurance, owner's letter, driver photo).
7. Live location during a ride, and the start PIN that proves the right car arrived.

**Who we defend against**

- Anonymous internet clients, including scripts that hammer search.
- A signed-in rider or driver trying to see or change someone else's data, or to raise their
  own role.
- A malicious or compromised third-party package.
- A leaked database credential or log file.
- Someone posing as a driver, or a vetted driver handing their account to someone else.
- A person who learns a ride id or share link and tries to follow or take over the ride.

**Trust boundaries**

```
 Browser / app ──HTTPS──▶ API ──TLS──▶ PostgreSQL
                          │
                          ├──HTTPS──▶ Identity provider (JWKS, read-only)
                          ├──HTTPS──▶ Google Routes API (server-side key)
                          └──signs──▶ Private document storage (provider not chosen)
 Browser / app ──signed link, PUT one file──▶ Private document storage
```

Everything crossing into the API is validated. The API trusts the identity provider's signing
keys and nothing a client sends about who it is.

## Controls

### Mapped to OWASP API Security Top 10 (2023)

| Risk                                            | Control                                                                                                                                                                                                                                                                                                                                                                                                                                       | Where                                                                                 | Tested |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------ |
| API1 Broken object level authorization          | Riders reach only their own application: the owner comes from the token's `sub`, never from the URL or body. Rides, documents and positions answer 404 to anyone not in them, the same as a missing id.                                                                                                                                                                                                                                       | `drivers.routes.ts`, `drivers.service.ts`, `rides.service.ts`, `documents.service.ts` | yes    |
| API2 Broken authentication                      | Access tokens verified against the identity provider's JWKS. Only RS256, ES256 and EdDSA; issuer, audience, `exp` and `sub` required; 5 s clock tolerance. `alg: none`, foreign keys, wrong issuer or audience and expired tokens are rejected.                                                                                                                                                                                               | `http/plugins/auth.ts`                                                                | yes    |
| API3 Broken object property level authorization | Request schemas are strict, so unknown fields such as `status` or `userId` are refused. Responses are serialised through their schemas, so undeclared fields never leave.                                                                                                                                                                                                                                                                     | `*.schemas.ts`, `app.ts`                                                              | yes    |
| API4 Unrestricted resource consumption          | 16 KB body limit, 100-character URL parameters, global rate limit per client address, a tighter limit on search, 3 s timeout on Google calls, 5 s statement timeout on the database.                                                                                                                                                                                                                                                          | `app.ts`, `security.ts`, `database.ts`                                                | yes    |
| API5 Broken function level authorization        | Staff routes require the `admin` role; unknown roles in a token are dropped. Every refusal is written to the audit log.                                                                                                                                                                                                                                                                                                                       | `requireRole` in `auth.ts`                                                            | yes    |
| API6 Sensitive business flows                   | One pending driver application per person, enforced by a partial unique index. A decision applies only to a pending application, so it cannot be flipped twice. Approval needs every document accepted and in date. Booking needs an `Idempotency-Key`. One ride under way per rider and per driver, enforced by indexes. Ride steps go through a state machine with a version check. Five PIN tries per ride, counted before the comparison. | `0001_init.sql`, `0002_ride_safety.sql`, `rides/ride.ts`, `rides.repository.ts`       | yes    |
| API7 Server-side request forgery                | The API calls only fixed hosts (the JWKS URL from config and `routes.googleapis.com`). No URL from a client is ever fetched.                                                                                                                                                                                                                                                                                                                  | `container.ts`, `google-routes-estimator.ts`                                          | n/a    |
| API8 Security misconfiguration                  | Helmet headers (CSP `default-src 'none'`, HSTS, `nosniff`, no referrer), CORS allowlist without credentials, `Cache-Control: no-store` by default, no `X-Powered-By`, config validated at start-up, database TLS required in production.                                                                                                                                                                                                      | `security.ts`, `config/env.ts`                                                        | yes    |
| API9 Improper inventory management              | Versioned under `/v1`. The OpenAPI description is generated from the same schemas the routes use, so it cannot drift.                                                                                                                                                                                                                                                                                                                         | `app.ts`                                                                              | yes    |
| API10 Unsafe consumption of APIs                | Google's answer is checked before use; any failure falls back to a straight-line estimate that is labelled as such. The key goes in a header, never in a URL or a log.                                                                                                                                                                                                                                                                        | `google-routes-estimator.ts`                                                          | yes    |

### Other controls

- **Injection.** All SQL goes through Drizzle with bound parameters. The only raw SQL is in
  migrations and fixed health checks. Inputs are validated with Zod before any code sees them.
- **Errors.** Clients get a problem document with a request id. Stack traces, SQL and library
  messages stay in the server log.
- **Web sign-in.** The browser never holds a token. The web server signs people in with the OpenID
  Connect code flow and PKCE, keeps the tokens in encrypted, HTTP-only, same-site cookies
  (`SESSION_SECRET`, 32+ characters, AES-256-GCM), and adds the bearer token when it passes
  `/api/v1/*` calls to the API (RFC 10017, the backend-for-frontend pattern). Writes through the
  proxy and sign-out must come from the site's own origin. Choosing "driver" at sign-up grants
  nothing: driver status comes from the driver record and staff rights from the `admin` group.
- **Logging.** Pino redacts `authorization`, cookies, the Google key header, phone numbers,
  plate numbers, PINs and tokens. The public share-link route writes no request log lines, since
  its token is in the path. Request ids are generated by the server, never taken from a client
  header.
- **Driver documents.** Files go straight to private storage through a five-minute link signed
  for one type, size and SHA-256; the API checks the stored file matches before review. Storage
  keys are random. Staff see files through a one-minute link, and each view is audited. See
  [ADR 0006](docs/adr/0006-driver-vetting.md).
- **Ride PIN and location.** Four digits from the secure random generator, compared in constant
  time, cleared when the ride starts or ends. Location is shared only between the two people in
  a ride and only for the steps that need it, only the latest position is kept, and it is
  deleted when the ride ends. Share links are 256-bit random tokens stored as hashes. See
  [ADR 0007](docs/adr/0007-rides-pin-and-location.md).
- **Audit trail.** Submissions, decisions and access refusals go to `audit_events`. A trigger
  makes the table append-only, so even the application's own role cannot edit or delete rows.
- **Client address.** `X-Forwarded-For` is trusted only for the configured number of proxy hops,
  so a client cannot fake its address to slip past rate limits.
- **Money.** Amounts are integer cents. Commission is a constant zero in the domain, not a field
  a client could send.
- **Migrations.** Each applied migration's checksum is stored. Editing an applied migration stops
  the deploy instead of silently diverging. A Postgres advisory lock stops two deploys migrating
  at once.

## Database roles (least privilege)

Run the API with a role that can read and write rows but cannot change the schema, and run
migrations with a separate owner role. The append-only audit trigger only holds if the API role
does not own the table.

```sql
CREATE ROLE windscreen_owner LOGIN;     -- runs `npm run db:migrate`, owns the tables
CREATE ROLE windscreen_app LOGIN;       -- used by the running API

GRANT USAGE ON SCHEMA public TO windscreen_app;
GRANT SELECT, INSERT, UPDATE ON driver_applications TO windscreen_app;
GRANT SELECT, INSERT ON audit_events TO windscreen_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO windscreen_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

## Supply chain

- Exact versions only (`save-exact` in `.npmrc`), installed with `npm ci` from the lockfile.
- `npm audit --audit-level=moderate` runs in `npm run check` and in CI.
- OSV-Scanner runs on every pull request and weekly; CodeQL runs on every pull request and
  weekly; Dependabot opens update pull requests for npm packages and GitHub Actions.
- `eslint-plugin-security` runs with the linter. Each suppression carries its reason.

## Findings log

Each review records what was checked, what was found and what was done.

### 11 December 2026: initial review

| Check                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm audit` (538 packages)       | 4 moderate findings, all one advisory: [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) in esbuild 0.24.2 and earlier. Its development server lets any website send requests to it and read the answers. It came in through `drizzle-kit` and `@esbuild-kit/*`, which were used only to generate migrations. **Fixed** by removing `drizzle-kit` and writing migrations as plain SQL with our own checked runner. `npm audit` now reports 0. |
| `eslint-plugin-security`         | 5 warnings for file reads with a variable path (`config/pricing.ts`, `infra/db/migrator.ts`, `infra/gtfs/read-feed.ts`). The paths come from deploy configuration or the repository, never from a request. Suppressed per file with that reason.                                                                                                                                                                                                                     |
| Design review against API Top 10 | Controls above put in place before the first release, each with a test: forged and unsigned tokens, mass assignment, role escalation, rate limits, oversized bodies, error leakage.                                                                                                                                                                                                                                                                                  |

### 11 December 2026: driver vetting, rides and location

| Check                   | Result                                                                                                                                                                                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PIN brute force         | The first design read the try count, compared the PIN, then wrote the new count. Parallel requests could all read the same count and get more than five guesses. **Fixed** by counting the try in one `UPDATE … WHERE pin_attempts < 5` before comparing. A test sends 10 guesses at once and gets exactly 5 through. |
| Ride lock-out by others | Tries are counted only for the assigned driver at pick-up, so a rider or stranger cannot lock someone's ride. Tested.                                                                                                                                                                                                 |
| Share token in logs     | The token sits in the URL path, which request logs record. **Fixed** by turning request logging off for that one route.                                                                                                                                                                                               |
| `npm audit`             | 0 vulnerabilities.                                                                                                                                                                                                                                                                                                    |

## Known gaps

These are accepted for now and tracked here so they are not forgotten.

- **Nearby cars are public.** `GET /v1/drivers/nearby` needs no sign-in so riders can see cars before
  they register. It returns positions rounded to about 110 m, a car type and minutes away, never an id or
  plate, and is rate limited. Anyone can learn roughly where taxis are; see ADR 0013.
- **Google key and privacy.** With `NEXT_PUBLIC_GOOGLE_MAPS_KEY` set, typed addresses and the rider's
  position go to Google from the browser. The key is public by design and must be restricted by referrer and
  API at Google; the privacy notice must say so (ADR 0014).
- **Place search is public** (`/v1/places/*`) and rate limited. If `GEOCODER_URL` is set, what people type
  is sent to that provider, so choose one whose privacy terms are acceptable.

- **Rate limits are per instance.** The limiter keeps counts in memory. Before running more than
  one API instance, move it to a shared store such as Redis.
- **Token revocation.** A token stays valid until it expires. Keep access tokens short-lived
  (15 minutes or less) at the identity provider.
- **GitHub Actions are pinned by version tag, not commit SHA.** Pin to SHAs once the repository
  is set up; Dependabot will keep them current.
- **Personal data retention.** How long driver applications and rider contact details are kept,
  and the privacy notice, are not decided yet.
- **Document storage.** No provider is chosen, so uploads answer 503. The provider must give a
  private, encrypted bucket, and uploads should be scanned for malware before staff open them.
- **Identity checks.** When to ask a driver for a selfie is decided in code; comparing it with
  their accepted photo needs a face-matching provider, not chosen yet.
- **Ride records.** Finished rides keep pick-up and drop-off points with no retention limit yet.
- **Emergency button, masked calling, route-deviation alerts.** Not built.
- **Web app headers.** The rider app's Content Security Policy is not set yet.
