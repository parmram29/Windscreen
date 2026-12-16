import { z } from 'zod';
import type { FastifyZodInstance } from '../../http/types.ts';
import { requireRole, requireSignedIn } from '../../http/plugins/auth.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type { DriverService } from './drivers.service.ts';
import {
  ApplicationIdParams,
  ApplicationView,
  DecisionBody,
  DriverApplicationBody,
  ListApplicationsQuery,
  ReviewView,
  toApplicationView,
  toReviewView,
} from './drivers.schemas.ts';

export interface DriverRoutesDeps {
  readonly drivers: DriverService;
  readonly audit: AuditLog;
}

export function driverRoutes(deps: DriverRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    app.post(
      '/drivers/applications',
      {
        preHandler: requireSignedIn(),
        schema: {
          summary: 'Apply to drive with Windscreen',
          body: DriverApplicationBody,
          response: { 201: ApplicationView },
        },
      },
      async (request, reply) => {
        const principal = await app.authenticate(request);
        const stored = await deps.drivers.apply(principal, request.body, request.id);
        return reply.status(201).send(toApplicationView(stored));
      },
    );

    app.get(
      '/drivers/applications/me',
      {
        preHandler: requireSignedIn(),
        schema: { summary: 'Your latest driver application', response: { 200: ApplicationView } },
      },
      async (request) =>
        toApplicationView(await deps.drivers.mine(await app.authenticate(request))),
    );

    app.get(
      '/admin/drivers/applications',
      {
        preHandler: requireRole(deps.audit, 'admin'),
        schema: {
          summary: 'Applications for staff to review',
          querystring: ListApplicationsQuery,
          response: { 200: z.object({ items: z.array(ReviewView) }) },
        },
      },
      async (request) => ({
        items: (await deps.drivers.list(request.query.status, request.query.limit)).map(
          toReviewView,
        ),
      }),
    );

    app.post(
      '/admin/drivers/applications/:id/decision',
      {
        preHandler: requireRole(deps.audit, 'admin'),
        schema: {
          summary: 'Approve or reject an application',
          params: ApplicationIdParams,
          body: DecisionBody,
          response: { 200: ReviewView },
        },
      },
      async (request) => {
        const reviewer = await app.authenticate(request);
        const stored = await deps.drivers.decide(
          reviewer,
          request.params.id,
          request.body,
          request.id,
        );
        return toReviewView(stored);
      },
    );
  };
}
