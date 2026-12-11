# Production readiness review

- Date: 2026-12-11
- Scope: `packages/domain` and `apps/api` on the `feat/api-backend` branch
- Compared with: published practice from Uber, Stripe's API design guidance, and the OWASP
  standards in [SECURITY.md](../SECURITY.md)

## Summary

The code is built the way a senior team would build a foundation: clear layers, strict types,
validated input, tested authorization, an audit trail, documented decisions and automated
supply-chain checks. It is **not yet a ride-hailing backend**. It searches and quotes trips and
vets driver applications, but there is no booking, dispatch, live trip, payment or rider-safety
flow yet. Those flows carry most of the security and safety obligations of an app like Uber, so
most of the gaps below sit in code that hasn't been written yet.

Status key: **Done**, **Partial**, **Missing**.

## Compared with production ride-hailing apps

| Area                          | What production apps do                                                                                                                                                                                             | Windscreen today                                                                                                                                                                                                                        | Status  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Driver screening at sign-up   | Uber checks government ID, a live photo, driving record and a criminal background check, with human review of any disqualifying record ([Uber](https://www.uber.com/us/en/newsroom/background-checks/)).            | Plate must match registration, vehicle must match, insurance must cover hire and be in date, rented cars need the owner's permission, staff approve. All of it is self-declared: no document photos, no licence or police record check. | Partial |
| Ongoing driver checks         | Uber re-runs background checks yearly and monitors continuously between checks ([Uber](https://www.uber.com/us/en/newsroom/background-checks/)).                                                                    | Insurance expiry is checked only at sign-up. Nothing suspends a driver when insurance or a licence lapses.                                                                                                                              | Missing |
| Right driver behind the wheel | Uber's Real-Time ID Check asks drivers at random for a selfie and blocks the account if it doesn't match ([Uber](https://www.uber.com/us/en/blog/real-time-id-check/)).                                             | None.                                                                                                                                                                                                                                   | Missing |
| Rider trip safety             | Share My Trip, an emergency button that sends location and vehicle details, a PIN to start the trip, route-deviation checks, on-trip reporting and 24/7 safety support ([Uber](https://www.uber.com/ride/safety/)). | None, because there are no live trips yet.                                                                                                                                                                                              | Missing |
| Contact privacy               | Calls and texts go through masked numbers ([Uber](https://www.uber.com/ride/safety/)).                                                                                                                              | Phone numbers and plates are redacted from logs. No masked calling, because there's no trip to call about yet.                                                                                                                          | Partial |
| Service area                  | Trips are limited to served regions.                                                                                                                                                                                | Every search outside Grenada's bounding box is refused. The box is a rectangle, not the island's outline.                                                                                                                               | Done    |
| Fare integrity                | Prices are computed on the server and shown up front.                                                                                                                                                               | Quotes are computed on the server from configured rates, with every line shown and commission fixed at zero. No quote is stored or locked yet, so a booking couldn't prove the price the rider saw.                                     | Partial |
| Payments and refunds          | Payment calls carry an idempotency key so a retry never charges twice ([Stripe](https://docs.stripe.com/api/idempotent_requests)). Refunds and payouts are monitored for fraud.                                     | No payment provider yet. No endpoint takes an idempotency key.                                                                                                                                                                          | Missing |
| Abuse and rate limits         | Limits per client, account and device.                                                                                                                                                                              | Per-address limits, with a tighter one on search. Counts are kept in memory for each instance, and there are no per-account limits.                                                                                                     | Partial |
| Account takeover              | Multi-factor sign-in, new-device checks, alerts on risky changes.                                                                                                                                                   | Sign-in is handed to an external identity provider, which is not chosen yet. The API checks tokens strictly. MFA and device checks depend on that provider.                                                                             | Partial |
| Staff actions                 | Least privilege, audit trail, second approver for sensitive actions.                                                                                                                                                | Admin role guard, append-only audit log, refusals recorded. One admin can approve a driver alone.                                                                                                                                       | Partial |
| Personal data                 | Minimise, encrypt sensitive fields, set retention, support export and deletion.                                                                                                                                     | Responses leave out internal ids, and logs redact personal fields. Data sits in plain columns, with no retention period and no export or delete.                                                                                        | Partial |
| Observability                 | Metrics, tracing, alerts, error tracking.                                                                                                                                                                           | Structured logs with request ids, liveness and readiness checks. No metrics, tracing or alerts.                                                                                                                                         | Partial |
| Incident response             | On-call, runbooks, a disclosure policy.                                                                                                                                                                             | A vulnerability reporting policy in SECURITY.md. No runbook or on-call.                                                                                                                                                                 | Partial |
| Supply chain                  | Locked dependencies, scanning, code analysis.                                                                                                                                                                       | Exact versions, `npm audit`, OSV-Scanner, CodeQL, Dependabot. Actions are pinned by tag, not by commit.                                                                                                                                 | Done    |

Haylup's App Store listing mentions "enhanced safety features" and card payments but doesn't say
what the features are or how drivers are vetted
([App Store](https://apps.apple.com/gd/app/haylup/id1583347768)), so there is nothing public to
compare against in detail.

## What a senior reviewer would flag first

1. **Build the trip lifecycle as an explicit state machine** (requested, offered, accepted,
   arrived, started, completed, cancelled) with allowed transitions enforced in the domain and
   in the database. Every safety feature above hangs off it.
2. **Make driver vetting verifiable, not self-declared.** Add document uploads (licence,
   registration, hire insurance, owner's letter), staff checks against the originals, expiry
   dates stored as data, and a scheduled job that suspends drivers whose documents lapse.
3. **Lock the quote.** Store each quote with an id and expiry so a booking charges exactly what
   the rider saw, and take an `Idempotency-Key` on every endpoint that creates a booking or a
   payment.
4. **Rider safety before launch:** a start-of-trip PIN, share trip status, an emergency button
   that sends location and vehicle details, and masked calling.
5. **Move rate limits to a shared store** and add per-account limits before running more than
   one instance.
6. **Run API tests against real Postgres in CI** as well as PGlite, since the two are close but
   not identical.
7. **Set data retention and encrypt sensitive columns** (contact numbers, documents) before
   storing real riders' details.
8. **Pin GitHub Actions to commit hashes.**

## What is already at a senior standard

- Business rules are pure functions with 47 unit tests, separate from HTTP and storage.
- Every endpoint validates input strictly, and responses can't leak undeclared fields.
- Authorization is tested end to end with forged, unsigned, expired and wrong-audience tokens.
- Configuration fails fast without echoing secrets. Database TLS is required in production.
- Migrations are checksummed and locked, and the audit log can't be edited.
- Decisions are written down (`docs/adr`), and so are known gaps (SECURITY.md).
