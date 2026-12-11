import { DomainError, type DomainErrorCode } from '@windscreen/domain';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { HttpError } from '../errors.ts';

/**
 * Every error leaves the API as an RFC 9457 problem document. Expected errors keep their message;
 * unexpected ones are logged in full and reach the caller only as a generic 500 with the request
 * id, so stack traces, SQL and internal names never leak (OWASP ASVS V16, error handling).
 */
interface Problem {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly requestId: string;
  readonly errors?: readonly { readonly path: string; readonly message: string }[];
}

const DOMAIN_STATUS: Readonly<Record<DomainErrorCode, number>> = {
  INVALID_LOCATION: 400,
  OUT_OF_SERVICE_AREA: 422,
  INVALID_BOOKING_OPTIONS: 422,
  NOT_ELIGIBLE: 422,
  NOT_FOUND: 404,
  CONFLICT: 409,
  FORBIDDEN: 403,
  INVALID_GTFS: 500,
  NOT_PRICED: 422,
  INVALID_TRANSITION: 409,
  WRONG_PIN: 422,
  PIN_LOCKED: 423,
  NOT_AVAILABLE: 503,
  UPLOAD_MISMATCH: 422,
  INVALID_INPUT: 422,
};

const TITLES: Readonly<Record<number, string>> = {
  400: 'Bad request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Request too large',
  415: 'Unsupported media type',
  422: 'Unprocessable request',
  423: 'Locked',
  429: 'Too many requests',
  500: 'Internal server error',
  503: 'Service unavailable',
};

function send(reply: FastifyReply, problem: Problem): FastifyReply {
  return reply.status(problem.status).type('application/problem+json').send(problem);
}

function problemOf(status: number, request: FastifyRequest, detail?: string): Problem {
  return {
    type: 'about:blank',
    title: TITLES[status] ?? 'Error',
    status,
    ...(detail === undefined ? {} : { detail }),
    requestId: request.id,
  };
}

export const errorHandlerPlugin = fp(
  (app: FastifyInstance) => {
    app.setErrorHandler((error: FastifyError, request, reply) => {
      if (hasZodFastifySchemaValidationErrors(error)) {
        return send(reply, {
          ...problemOf(400, request, 'Some fields are missing or not valid'),
          errors: error.validation.map((issue) => ({
            path: issue.instancePath.replace(/^\//, '').replaceAll('/', '.') || '(body)',
            message: issue.message ?? 'Invalid value',
          })),
        });
      }

      if (error instanceof DomainError) {
        const status = DOMAIN_STATUS[error.code];
        if (status >= 500 && status !== 503) {
          request.log.error({ err: error }, 'domain invariant broken');
          return send(reply, problemOf(500, request));
        }
        return send(reply, {
          ...problemOf(status, request, error.message),
          type: `urn:windscreen:${error.code}`,
          ...(error.violations.length > 0 ? { errors: error.violations } : {}),
        });
      }

      if (error instanceof HttpError) {
        return send(reply, problemOf(error.statusCode, request, error.message));
      }

      // Fastify's own client errors (bad JSON, body too large, rate limited) are safe to explain.
      const status = error.statusCode ?? 500;
      if (status >= 400 && status < 500) {
        return send(reply, problemOf(status, request, error.message));
      }

      request.log.error({ err: error }, 'unhandled error');
      return send(reply, problemOf(500, request));
    });

    app.setNotFoundHandler((request, reply) =>
      send(reply, problemOf(404, request, 'No such endpoint')),
    );
  },
  { name: 'error-handler' },
);
