import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';

/** Methods the API's routes use. Anything else is refused at preflight. */
export const CORS_METHODS = ['GET', 'POST', 'PUT', 'DELETE'] as const;
/** Request headers a browser client sends: the bearer token, JSON bodies and booking retries. */
export const CORS_HEADERS = ['Authorization', 'Content-Type', 'Idempotency-Key'] as const;

export interface SecurityOptions {
  readonly corsOrigins: readonly string[];
  readonly requestsPerMinute: number;
}

/**
 * Transport-level protections applied to every route:
 * - security headers suited to a JSON API (no scripts, no framing, no MIME sniffing);
 * - CORS limited to an explicit list of origins, without cookies, since auth is a bearer token;
 * - a per-client rate limit, tightened further on expensive routes (OWASP API4:2023).
 */
export const securityPlugin = fp(
  async (app: FastifyInstance, options: SecurityOptions) => {
    await app.register(helmet, {
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: { maxAge: 31_536_000, includeSubDomains: true, preload: false },
      referrerPolicy: { policy: 'no-referrer' },
    });

    await app.register(cors, {
      origin: options.corsOrigins.length === 0 ? false : [...options.corsOrigins],
      // Every method and request header a route uses must be listed, or the browser's preflight
      // fails and the web app cannot call it (http.test.ts checks this against the routes).
      methods: [...CORS_METHODS],
      allowedHeaders: [...CORS_HEADERS],
      credentials: false,
      maxAge: 600,
    });

    await app.register(rateLimit, {
      global: true,
      max: options.requestsPerMinute,
      timeWindow: '1 minute',
      // Limits run before authentication, so they key on the client address. Behind a proxy,
      // TRUST_PROXY_HOPS must be set or every rider would share the proxy's address.
      keyGenerator: (request) => request.ip,
    });

    app.addHook('onSend', async (_request, reply) => {
      reply.header('Cache-Control', reply.getHeader('Cache-Control') ?? 'no-store');
    });
  },
  { name: 'security' },
);
