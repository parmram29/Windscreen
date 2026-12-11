# 0002. Run TypeScript directly on Node 22.18+

- Status: accepted
- Date: 2026-12-11

## Context

A compile step for the API and domain package means build output to keep in sync, source maps
to debug through and one more thing to break in CI. Node 22.18 strips TypeScript types natively
without a flag.

## Decision

Run `.ts` files directly with Node. Import with explicit `.ts` extensions. The base tsconfig
sets `erasableSyntaxOnly`, `allowImportingTsExtensions`, `verbatimModuleSyntax` and `noEmit`,
and `tsc` is used only to check types.

## Consequences

- No build step for the API; stack traces point at the real source lines.
- Syntax that needs code generation is not allowed: no `enum`, no `namespace`, no constructor
  parameter properties. Use union types, `as const` objects and plain fields instead.
- Node never strips types inside `node_modules`. The domain package works because npm links it
  from `packages/`, so do not publish it to a registry as `.ts` without revisiting this.
- `tsc --noEmit` and the linter must run in CI, since Node does not check types.
