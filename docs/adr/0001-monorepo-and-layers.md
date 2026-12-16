# 0001. One repository, three layers

- Status: accepted
- Date: 2026-12-11

## Context

Windscreen has a rider app, an API and a set of business rules (fares, zones, taxi quotes,
driver eligibility) that both need. Several people should be able to fix a fare rule or an
endpoint without learning the whole system first.

## Decision

Use one npm-workspaces repository with three parts and one-way dependencies:

- `packages/domain`: the business rules as plain functions and types. No I/O, no framework,
  no clock or network access except through parameters.
- `apps/api`: Fastify. Each feature is a module with `routes`, `schemas`, `service` and
  `repository` files. `container.ts` is the only place that builds concrete objects.
- `apps/web`: Next.js rider app.

`web → api → domain`, never the other way.

Amended 11 December 2026: the web app may also import `packages/domain` directly to read
published data, such as the bus network and its fares, so bus search works without a server
round trip. Anything that involves a user, a booking or a payment still goes through the API.

## Consequences

- Rules are tested quickly and without mocks, and the same code prices a trip on the server and
  could show an estimate offline later.
- Swapping Postgres, Google or the identity provider touches only `infra/` and the container.
- There is more structure than a single file would need. The CONTRIBUTING table says where each
  kind of change goes, so the structure helps rather than slows.
