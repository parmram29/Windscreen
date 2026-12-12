# 0010. Driver verification

Status: accepted for the build; the policy numbers are proposals (see README, open decisions).

## Context

Riders get into a stranger's car, so the plate, the insurance and the driver must be real. We looked for a
way to check them against the source and found none (research 2026-12-12):

- Vehicle licensing is split between the Inland Revenue Division and the Royal Grenada Police Force
  Licence Department. Owners need the original insurance policy and a current inspection certificate to
  collect the licence decal. The Ministry of Finance's notice on paying online mentions no tool for
  checking a plate or a policy.
- The police run an annual inspection window (2 January to 30 June in 2026) that covers hiring cars and
  omnibuses.
- We found no public plate lookup and no insurance verification service, and nothing on the Transport
  Commission's taxi driver requirements. These are open questions for the authorities, not assumptions.

Because no source check exists, nothing in this app can prove a document is genuine.

## Decision

Verification is layered. A computer does everything it can; a person makes the one decision it cannot.

1. **Automatic checks** (`packages/domain/src/drivers/verification.ts`, pure and unit tested). Every required
   document must be attached, an accepted file type and under 10 MB. Every detail is copied from it. Dates
   must be real, in order, and not already past, with 14 days of life left. Insurance must cover hire. The
   plate must be identical on the driver's entry and on every document. The vehicle rules from sign-up
   (age, seats, make, model and year against the registration) run on the registration's details. A
   shared plate or differing names do not block; they are passed to the reviewer with the reason.
2. **A person decides.** Approval is only possible from "in review", re-runs the automatic checks the
   moment it is clicked (a document may have lapsed while waiting), names the reviewer, and requires the
   reviewer to confirm four things done outside the app: documents look genuine, the plate matches the
   vehicle photo, the licence photo matches the driver, and the insurer confirmed the policy. Rejection
   needs a reason the driver can read. Every step is recorded with who and when.
3. **Expiry is automatic.** `standing()` suspends an approved driver the day any document runs out, with
   no one needing to notice, and lists documents inside the reminder window (30, 14, 7 and 1 day).
   Renewing means reopening the case and passing review again.

A source check slots in later as one more reviewer confirmation, or as an automatic check, once the
authorities agree to one. Asking the Inland Revenue Division, the police and the Transport Commission for
that arrangement is the most valuable follow-up.

## What is built now

- The domain rules and state machine above, with tests.
- The driver's page, `/drivers/verify`: photo and details for each document, live per-document problems,
  an outcome panel, and the dates each document runs out. It runs entirely in the browser. Typed details are
  kept in `localStorage` so a reload does not lose them. Photos are never stored. Nothing is sent anywhere
  and the page says so.

## What is not built, and why

- **Storage and sending.** There is no backend, so documents are not uploaded and no one can review them.
  Documents are identity papers: they need encrypted storage, access limited to reviewers, a retention
  period and a data-protection review under Grenada law, which I have not verified. This needs a decision
  before any upload exists.
- **The reviewer screen.** Reviewing needs sign-in and an audit log. A reviewer page in the public app with
  no sign-in would be worse than none, so the reviewer rules exist (`decideCase`) and the screen waits for
  authentication.
- **Reminders.** `remindersDue()` says who to remind today; sending needs a notifier and a scheduler.
- **Reading documents automatically (OCR).** Possible later, but it only saves typing: it cannot tell a
  genuine document from a forged one, and drivers read their own papers faster than a model on a phone.

## Consequences

- Fraud that passes review (a skilful forgery, a real policy since cancelled) is not caught by the
  app. The insurer call and the reviewer's judgement are the defence, which is why the insurer
  confirmation is a required tick and not an optional one.
- The list of required documents is a proposal. Change `DOCUMENT_RULES` and every check follows.
