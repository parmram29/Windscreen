import { z } from 'zod';
import type { FastifyZodInstance } from '../../http/types.ts';

export interface HealthDeps {
  /** Resolves when the database answers; rejects otherwise. */
  readonly pingDatabase: () => Promise<void>;
}

/** Liveness and readiness for the platform's health checks. They reveal no versions or config. */
export function healthRoutes(deps: HealthDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    const Status = z.object({ status: z.enum(['ok', 'unavailable']) });

    app.get('/health/live', { schema: { response: { 200: Status } } }, async () => ({
      status: 'ok' as const,
    }));

    app.get(
      '/health/ready',
      { schema: { response: { 200: Status, 503: Status } } },
      async (request, reply) => {
        try {
          await deps.pingDatabase();
          return { status: 'ok' as const };
        } catch (error) {
          request.log.warn({ err: error }, 'readiness check failed');
          return reply.status(503).send({ status: 'unavailable' });
        }
      },
    );
  };
}
