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
The API (ADR 0006, PR "driver vetting") is the source of truth; the pre-screen is a layer in front of it.

1. **Pre-screen, in the browser** (`packages/domain/src/drivers/prescreen.ts`, pure and unit tested). Every
   required paper is attached, an accepted type and under 10 MB. Details copied from it are real dates,
   not past, with 14 days left. Insurance covers hire. The plate is identical everywhere. Vehicle rules
   (age, seats, make, model and year) run on the registration's details. It tells the driver what to fix
   before anything is sent, and passes the softer differences (shared plate, differing names) on as notes.
   The server runs its own checks again (`assessDriverApplication`); the pre-screen is a convenience,
   never the gate.
2. **Send for review.** A signed-in driver sends the application and then each paper. Each file is declared
   with its SHA-256, uploaded to a short-lived signed link, then confirmed; the server refuses a file that is
   not the one declared (`DocumentStore`).
3. **A person decides** (`/review`, staff only). Staff open each original through a one-minute link, enter the
   expiry from the paper themselves (the driver's typed date is only a guide), accept or send back with a
   note, and approve or refuse the application with a reason. A staff member cannot decide their own
   application. Every step is in the audit log.
4. **Expiry is automatic.** The daily compliance job suspends a driver the day any document runs out
   (`assessStanding`).

A source check slots in later as one more reviewer confirmation, or as an automatic check, once the
authorities agree to one. Asking the Inland Revenue Division, the police and the Transport Commission for
that arrangement is the most valuable follow-up.

## What is built now

- The pre-screen and the driver page `/drivers/verify`, wired to the API when signed in; signed out it
  shows the pre-screen and a link to create a driver account.
- `/account`: the driver's own application and per-document status, as the API reports it.
- `/review`: the staff queue described above. The page is a convenience; the API enforces the `admin` role.
- Sign-in through an OIDC provider (ADR 0011) with a local development provider and local document storage.

## Recommended additions, pending the authorities

The API's list is the licence, registration, hire insurance, a driver photo and, when rented, the owner's
permission. Research suggests three more that are worth asking the authorities about before launch: the
police inspection certificate, the licence decal, and a photo of the vehicle showing its plate. Insurer
confirmation by phone is a reviewer step, not a paper. Adding a paper means changing `DOCUMENT_KINDS` in
the domain and a migration.

## What is not built, and why

- **Production storage.** Only the local development store exists. A private, encrypted bucket behind the
  same `DocumentStore` port is the next step, with a retention period and a data-protection review under
  Grenada law (Data Protection Act No. 1 of 2023, commencement unconfirmed; treat it as applying).
- **Reminders.** Reminder emails or messages need a notifier and a scheduler; suspension on expiry works.
- **Reading documents automatically (OCR).** Possible later, but it only saves typing: it cannot tell a
  genuine document from a forged one.
- **Face matching** between the licence and the photo, and a police certificate of character: undecided.

## Consequences

- Fraud that passes review (a skilful forgery, a real policy since cancelled) is not caught by the app.
  The insurer call and the reviewer's judgement are the defence.
- The list of required papers is a proposal. Change the domain's lists and every check follows.
