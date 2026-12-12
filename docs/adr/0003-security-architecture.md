# 0003. Security architecture: external identity, stateless API

- Status: accepted
- Date: 2026-12-11

## Context

The API handles personal details and decides who may drive. Building password storage,
password reset and multi-factor sign-in ourselves is a large source of risk for a small team.

## Decision

- Sign-in belongs to an external OpenID Connect provider. The API only verifies its access
  tokens against the provider's published keys (JWKS), with asymmetric algorithms only. The API
  holds no signing key and cannot mint tokens.
- Roles (`rider`, `driver`, `admin`) come from one configured claim. Unknown roles are dropped.
- The API is stateless: no sessions or cookies, so no CSRF surface, and CORS allows no
  credentials.
- Every request is validated by a Zod schema at the edge; responses are serialised through
  schemas so undeclared fields are never sent.
- Security-relevant actions and refusals are written to an append-only audit table.
- Target OWASP ASVS 5.0 Level 2. SECURITY.md maps controls to the API Security Top 10.

## Consequences

- The identity provider is still to be chosen. Any OIDC provider with a JWKS endpoint works
  without code changes.
- A token cannot be revoked before it expires, so access tokens must be short-lived.
- Tests sign their own tokens with a local key pair, so authorization is tested end to end
  without a network.
