import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import { errors as joseErrors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import type { AuditLog } from '../../modules/audit/audit.service.ts';
import { ForbiddenError, UnauthorizedError } from '../errors.ts';

export const ROLES = ['rider', 'driver', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Who is making the request, taken only from a verified access token. */
export interface Principal {
  readonly userId: string;
  readonly roles: ReadonlySet<Role>;
}

declare module 'fastify' {
  interface FastifyRequest {
    principal: Principal | null;
  }
  interface FastifyInstance {
    authenticate(request: FastifyRequest): Promise<Principal>;
  }
}

export interface AuthOptions {
  /** Looks up the signing key: a remote JWKS in production, a local key set in tests. */
  readonly getKey: JWTVerifyGetKey;
  readonly issuer: string;
  readonly audience: string;
  /** Where the audience lives: `aud` normally, `client_id` in Amazon Cognito access tokens. */
  readonly audienceClaim?: 'aud' | 'client_id';
  /** Dotted path to the roles array inside the token, such as "app_metadata.roles". */
  readonly rolesClaim: string;
}

/** Only asymmetric algorithms: the API can verify tokens but never mint them. */
const ALLOWED_ALGORITHMS = ['RS256', 'ES256', 'EdDSA'];
const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/**
 * Verifies bearer tokens issued by the identity provider (signature, issuer, audience, expiry,
 * algorithm) and exposes the caller as `request.principal`. Windscreen stores no passwords.
 */
export const authPlugin = fp(
  (app: FastifyInstance, options: AuthOptions) => {
    app.decorateRequest('principal', null);

    app.decorate('authenticate', async (request: FastifyRequest): Promise<Principal> => {
      if (request.principal !== null) return request.principal;

      const match = BEARER.exec(request.headers.authorization ?? '');
      if (match?.[1] === undefined) throw new UnauthorizedError();

      let payload: JWTPayload;
      try {
        ({ payload } = await jwtVerify(match[1], options.getKey, {
          issuer: options.issuer,
          // Cognito access tokens have no `aud`; their audience is checked below instead.
          ...(options.audienceClaim === 'client_id' ? {} : { audience: options.audience }),
          algorithms: ALLOWED_ALGORITHMS,
          clockTolerance: 5,
          requiredClaims: ['sub', 'exp'],
        }));
      } catch (error) {
        if (error instanceof joseErrors.JOSEError) {
          request.log.info({ code: error.code }, 'access token rejected');
          throw new UnauthorizedError('Your session is not valid; sign in again');
        }
        throw error;
      }

      if (options.audienceClaim === 'client_id' && payload['client_id'] !== options.audience) {
        request.log.info('access token rejected: wrong client');
        throw new UnauthorizedError('Your session is not valid; sign in again');
      }

      const principal: Principal = {
        userId: payload.sub as string,
        roles: new Set(readRoles(payload, options.rolesClaim)),
      };
      request.principal = principal;
      return principal;
    });
  },
  { name: 'auth' },
);

function readRoles(payload: JWTPayload, path: string): Role[] {
  let value: unknown = payload;
  for (const key of path.split('.')) {
    value =
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[key]
        : undefined;
  }
  if (!Array.isArray(value)) return [];
  // Unknown role names are dropped, never passed through.
  return value.filter((role): role is Role => (ROLES as readonly unknown[]).includes(role));
}

/** Route guard: the caller must be signed in. */
export function requireSignedIn(): preHandlerAsyncHookHandler {
  return async function signedIn(request) {
    await request.server.authenticate(request);
  };
}

/**
 * Route guard: the caller must hold at least one of `roles`. Refusals are written to the audit
 * log, so repeated probing of staff endpoints is visible (OWASP API5:2023).
 */
export function requireRole(
  audit: AuditLog,
  ...roles: readonly Role[]
): preHandlerAsyncHookHandler {
  return async function hasRole(request) {
    const principal = await request.server.authenticate(request);
    if (roles.some((role) => principal.roles.has(role))) return;

    await audit.record({
      actor: principal,
      action: 'access.denied',
      target: { type: 'endpoint', id: request.routeOptions.url ?? request.url },
      outcome: 'denied',
      requestId: request.id,
    });
    throw new ForbiddenError();
  };
}
