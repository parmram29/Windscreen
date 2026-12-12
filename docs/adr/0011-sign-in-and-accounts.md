# 0011. Sign-in: Amazon Cognito behind a standard OIDC login, reached through the web server

- Status: accepted for the build. The Cognito user pool has not been created; see "Before launch".
- Date: 2026-12-12

## Context

[ADR 0003](0003-security-architecture.md) already decided that sign-in belongs to an external OpenID Connect
provider and the API only verifies its tokens (JWKS, asymmetric algorithms, no sessions, no passwords stored).
It left the provider open. The product needs rider and driver sign-up like other ride apps, with a phone
number on the account, and a way to tell staff from drivers.

## Decision

**Provider: Amazon Cognito user pool**, Essentials plan.

- It is an OIDC provider with a JWKS endpoint, so the API needs no provider-specific code.
- Free for the first 10,000 monthly active users, with no 12-month expiry; Essentials is $0.015 per user
  after that. SMS is billed separately through Amazon SNS
  ([pricing](https://aws.amazon.com/cognito/pricing/)). Grenada (+1 473) is on AWS's supported SMS list, with a
  sender ID as the origination identity
  ([AWS](https://docs.aws.amazon.com/end-user-messaging/latest/userguide/nx-supported-countries-north-america.html)).
- Staff and drivers can be Cognito groups; the `cognito:groups` claim is the one configured roles claim.
- Driver documents want a private encrypted bucket with short-lived signed links (ADR 0006). S3 does that, so
  identity and storage can sit with one vendor and one bill.

**Rejected**

- _Passwords in our own database._ ADR 0003 refuses it: storage, reset and multi-factor are a large risk for
  a small team.
- _Auth0._ Equivalent in code. Its free plan covers 25,000 users, but SMS sign-in appears to start on a paid
  plan ([pricing](https://auth0.com/pricing)), and phone numbers matter here. It stays the drop-in alternative:
  change four environment variables.
- _Keycloak, self-hosted._ Free, but we would run, patch and back up a security-critical service, and it has
  no built-in SMS.

**How the web app signs people in.** The browser never holds a token. The Next.js server runs the Authorization
Code flow with PKCE, keeps the access and refresh tokens in an encrypted, HTTP-only cookie, and forwards `/api/v1/*`
to the API with the bearer token attached. This is the "BFF proxy" pattern in
[RFC 10017 (BCP 212), OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017), which
keeps tokens out of scripts. It needs no change to the stateless API of ADR 0003: the API still sees a bearer
token and nothing else. Sign-up and sign-in screens are the provider's login page, opened with a hint for
"sign up" and for rider or driver.

**Roles.** Choosing "driver" at sign-up only means intent. It grants nothing. Whether someone may drive comes
from the driver record, created when staff approve vetted documents (ADR 0006). Staff are an `admin` group
assigned by an administrator in the user pool, never by a sign-up form.

**Cognito quirk.** Cognito access tokens carry the app client in `client_id`, not `aud`
([docs](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html)).
The API therefore reads the audience from a configurable claim, `AUTH_AUDIENCE_CLAIM` (`aud` by default,
`client_id` for Cognito), and still refuses a token whose value does not match.

**Local development.** `npm run dev:idp` runs a small OIDC provider (`apps/api/dev/dev-idp.ts`) that speaks the
same protocol, with a sign-up and sign-in page. It refuses to start when `NODE_ENV=production`. Everything else
(web, API, tests) is identical to production apart from four environment values.

## Before launch (needs the account owner)

1. Create the user pool and app client (public client, PKCE, redirect URI `https://<site>/auth/callback`).
2. Require a verified email or phone number; turn on SMS verification and register an SMS sender ID. A new AWS
   account starts in the SNS SMS sandbox with a small spending limit, so request production access early.
3. Create the `admin` and `driver` groups; add the first staff member by hand.
4. Set `AUTH_ISSUER`, `AUTH_JWKS_URL`, `AUTH_AUDIENCE` (the app client id), `AUTH_AUDIENCE_CLAIM=client_id` and
   `AUTH_ROLES_CLAIM=cognito:groups` on the API, and the `AUTH_*` and `SESSION_SECRET` values on the web server.
5. Run one real sign-up, sign-in and token refresh against it. **Nothing here has been run against Cognito**;
   the flow is tested against the local provider only.

## Consequences

- Sign-up screens are the provider's page, so their look is limited to what Cognito's managed login allows.
- Tokens cannot be revoked before they expire, so access tokens stay short (15 minutes in the local provider).
- Personal data (name, email, phone) lives in the user pool. Grenada's Data Protection Act, No. 1 of 2023,
  sets notice, retention, security and disclosure duties. Its commencement date is unclear in the sources I
  could read, so treat it as applying and confirm with counsel.
