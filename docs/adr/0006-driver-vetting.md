# 0006. Vet drivers with checked documents, expiry tracking and identity checks

- Status: proposed
- Date: 2026-12-11

## Context

Riders get into a stranger's car, so the app has to stand behind who that stranger is. The large
ride apps check a licence, the vehicle's papers and insurance before a first trip, re-check them
when they lapse, and from time to time ask the driver for a selfie to confirm the vetted person
is the one driving ([Uber: real-time ID check](https://www.uber.com/us/en/blog/real-time-id-check/),
[Uber: background checks](https://www.uber.com/us/en/newsroom/background-checks/)). The sign-up
rules already check that the plate matches the registration, the insurance covers hire and a
rented car has the owner's permission, but those were what the applicant typed, not what an
official document says.

## Decision

1. **Documents are uploaded, then checked by a person.** A driver uploads a photo or PDF of the
   licence, registration, insurance that covers hire, the owner's written permission when the car
   is rented, and a clear photo of themselves. Staff compare each against the original and accept
   or reject it with a reason the driver sees.
2. **Uploads never pass through the API.** The API issues a five-minute signed link for one file,
   of a declared type (JPEG, PNG or PDF), size (10 MB at most) and SHA-256. The storage key is
   random and server-made. When the driver confirms, the API checks that the stored file matches
   the declaration before it goes to review. Staff view a file through a one-minute link, and each
   view is written to the audit log.
3. **Expiry dates come from staff, not the driver.** Accepting a licence, registration or
   insurance needs the date printed on it, and an already expired document cannot be accepted.
4. **Approval needs every required document accepted and in date.** It also counts as the first
   in-person check, and it creates the driver record in the same transaction.
5. **Standing is re-checked daily.** A job (`npm run job:driver-compliance`) suspends a driver
   whose document has lapsed or whose yearly in-person check is overdue, and reinstates them once
   it is fixed. Accepting a renewed document re-checks at once. Staff can also suspend a driver
   at once with a reason the driver sees (`POST /v1/admin/drivers/:userId/suspend`). The job never
   lifts that; only staff can (`/reinstate`), and the driver goes back on the road only if their
   documents and yearly check are also in order. It also lists drivers whose documents run out within 30 days, for reminders.
6. **Nobody vets themselves.** Staff cannot decide their own application, review their own
   documents, or record, suspend or reinstate their own driver record. Each attempt is refused
   with 403 and kept in the audit log.
7. **Only drivers in good standing see or take requests**, and only for their own tier. Driver
   status comes from the driver record, never from a role in the access token.
8. **Identity checks are designed, not yet switched on.** `shouldAskForIdentityCheck` decides when
   to ask: always for a driver never checked, never twice within 24 hours, at random (10%) when a
   driver goes online, and always after 14 days. Comparing the selfie with the accepted driver
   photo needs a face-matching provider, which is an open decision.

## Consequences

- No document storage provider is chosen yet, so upload endpoints answer 503 until one is wired
  in behind the `DocumentStore` port. The bucket must be private, encrypted at rest, with no
  public listing and a lifecycle rule for retention.
- A police certificate of character is not modelled. Whether to require one, and how to verify
  it, is an open decision for the team and local counsel.
- The 365-day re-check, 30-day warning and identity-check numbers are proposals
  (`PROPOSED_COMPLIANCE_POLICY`, `PROPOSED_IDENTITY_CHECK_POLICY`).
- How long documents are kept after a driver leaves is an open decision; it needs a legal view
  under Grenada's data protection law.
