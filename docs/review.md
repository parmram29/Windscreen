# Production readiness review

- Date: 2026-12-11
- Scope: `packages/domain` and `apps/api` on the `feat/api-backend` branch, updated for
  `feat/ride-safety`
- Compared with: published practice from Uber, Stripe's API design guidance, and the OWASP
  standards in [SECURITY.md](../SECURITY.md)

## Summary

The code is built the way a senior team would build a foundation: clear layers, strict types,
validated input, tested authorization, an audit trail, documented decisions and automated
supply-chain checks. With `feat/ride-safety` it now covers driver vetting with checked documents,
the ride lifecycle, a start PIN, live location and trip sharing. Payments, dispatch beyond a
simple request list, an emergency button and masked calling are still to build, and several
providers (document storage, face matching, payments) are open decisions.

Status key: **Done**, **Partial**, **Missing**.

## Compared with production ride-hailing apps

| Area                          | What production apps do                                                                                                                                                                                             | Windscreen today                                                                                                                                                                                                                                                                                        | Status  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Driver screening at sign-up   | Uber checks government ID, a live photo, driving record and a criminal background check, with human review of any disqualifying record ([Uber](https://www.uber.com/us/en/newsroom/background-checks/)).            | Plate, vehicle, insurance and owner's permission are checked automatically, then staff check uploaded photos of the licence, registration, insurance, owner's letter and the driver against the originals, recording each expiry date. Approval needs all of them accepted. No police record check yet. | Partial |
| Ongoing driver checks         | Uber re-runs background checks yearly and monitors continuously between checks ([Uber](https://www.uber.com/us/en/newsroom/background-checks/)).                                                                    | A daily job suspends a driver when a document lapses or the yearly in-person check is overdue, and reinstates them when it is fixed. Drivers with documents expiring within 30 days are listed for reminders.                                                                                           | Done    |
| Right driver behind the wheel | Uber's Real-Time ID Check asks drivers at random for a selfie and blocks the account if it doesn't match ([Uber](https://www.uber.com/us/en/blog/real-time-id-check/)).                                             | When to ask for a selfie is decided in code (random, at most daily, at least every 14 days). The face match needs a provider that is not chosen yet.                                                                                                                                                    | Partial |
| Rider trip safety             | Share My Trip, an emergency button that sends location and vehicle details, a PIN to start the trip, route-deviation checks, on-trip reporting and 24/7 safety support ([Uber](https://www.uber.com/ride/safety/)). | A four-digit PIN is needed to start the ride, with five tries. The rider and driver see each other live only during the ride, and the rider can share the trip with up to three people. No emergency button or route-deviation check yet.                                                               | Partial |
| Contact privacy               | Calls and texts go through masked numbers ([Uber](https://www.uber.com/ride/safety/)).                                                                                                                              | Phone numbers and plates are redacted from logs. No masked calling, because there's no trip to call about yet.                                                                                                                                                                                          | Partial |
| Service area                  | Trips are limited to served regions.                                                                                                                                                                                | Every search outside Grenada's bounding box is refused. The box is a rectangle, not the island's outline.                                                                                                                                                                                               | Done    |
| Fare integrity                | Prices are computed on the server and shown up front.                                                                                                                                                               | Quotes are computed on the server from configured rates, with every line shown and commission fixed at zero. Each booked ride stores the quote the rider saw.                                                                                                                                           | Done    |
| Payments and refunds          | Payment calls carry an idempotency key so a retry never charges twice ([Stripe](https://docs.stripe.com/api/idempotent_requests)). Refunds and payouts are monitored for fraud.                                     | No payment provider yet. Ride booking already takes an idempotency key, so a retry never books twice.                                                                                                                                                                                                   | Missing |
| Abuse and rate limits         | Limits per client, account and device.                                                                                                                                                                              | Per-address limits, with a tighter one on search. Counts are kept in memory for each instance, and there are no per-account limits.                                                                                                                                                                     | Partial |
| Account takeover              | Multi-factor sign-in, new-device checks, alerts on risky changes.                                                                                                                                                   | Sign-in is handed to an external identity provider, which is not chosen yet. The API checks tokens strictly. MFA and device checks depend on that provider.                                                                                                                                             | Partial |
| Staff actions                 | Least privilege, audit trail, second approver for sensitive actions.                                                                                                                                                | Admin role guard, append-only audit log, refusals recorded. One admin can approve a driver alone.                                                                                                                                                                                                       | Partial |
| Personal data                 | Minimise, encrypt sensitive fields, set retention, support export and deletion.                                                                                                                                     | Responses leave out internal ids, and logs redact personal fields. Data sits in plain columns, with no retention period and no export or delete.                                                                                                                                                        | Partial |
| Observability                 | Metrics, tracing, alerts, error tracking.                                                                                                                                                                           | Structured logs with request ids, liveness and readiness checks. No metrics, tracing or alerts.                                                                                                                                                                                                         | Partial |
| Incident response             | On-call, runbooks, a disclosure policy.                                                                                                                                                                             | A vulnerability reporting policy in SECURITY.md. No runbook or on-call.                                                                                                                                                                                                                                 | Partial |
| Supply chain                  | Locked dependencies, scanning, code analysis.                                                                                                                                                                       | Exact versions, `npm audit`, OSV-Scanner, CodeQL, Dependabot. Actions are pinned by tag, not by commit.                                                                                                                                                                                                 | Done    |

Haylup's App Store listing mentions "enhanced safety features" and card payments but doesn't say
what the features are or how drivers are vetted
([App Store](https://apps.apple.com/gd/app/haylup/id1583347768)), so there is nothing public to
compare against in detail.

## What a senior reviewer would flag first

1. ~~Build the trip lifecycle as an explicit state machine.~~ Done on `feat/ride-safety`
   ([ADR 0007](adr/0007-rides-pin-and-location.md)).
2. ~~Make driver vetting verifiable, not self-declared.~~ Done on `feat/ride-safety`
   ([ADR 0006](adr/0006-driver-vetting.md)); choosing a storage provider is still open.
3. **Lock the quote for payment.** Each ride now stores its quote and booking takes an
   `Idempotency-Key`; payments will need the same.
4. **Rider safety before launch:** the PIN and trip sharing are built; an emergency button and
   masked calling are still to do.
5. **Move rate limits to a shared store** and add per-account limits before running more than
   one instance.
6. **Run API tests against real Postgres in CI** as well as PGlite, since the two are close but
   not identical.
7. **Set data retention and encrypt sensitive columns** (contact numbers, documents) before
   storing real riders' details.
8. **Pin GitHub Actions to commit hashes.**

## Fixed after the code review of 11 December 2026

- **Browser access:** CORS now allows PUT, DELETE and the `Idempotency-Key` header, and a test
  checks the allowed methods against every registered route.
- **Rider stuck mid-ride:** either side can end a ride in progress.
- **Late positions:** a position is saved only after re-checking the ride under a row lock.
- **Suspended drivers:** must be in good standing to arrive and start, not only to accept.
- **Staff suspensions:** staff can suspend and reinstate a driver.
- **Separation of duties:** staff cannot decide, review or change their own driver record.
- **PIN race:** a try that loses a race is judged on the ride as it is now, so the caller gets
  423 or 409 and the lock is recorded once.

## What is already at a senior standard

- Business rules are pure functions with 71 unit tests, separate from HTTP and storage.
- Every endpoint validates input strictly, and responses can't leak undeclared fields.
- Authorization is tested end to end with forged, unsigned, expired and wrong-audience tokens.
- Configuration fails fast without echoing secrets. Database TLS is required in production.
- Migrations are checksummed and locked, and the audit log can't be edited.
- Decisions are written down (`docs/adr`), and so are known gaps (SECURITY.md).
