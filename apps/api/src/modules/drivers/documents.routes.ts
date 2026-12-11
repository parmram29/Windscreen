import { z } from 'zod';
import { requireRole, requireSignedIn } from '../../http/plugins/auth.ts';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type { ComplianceService } from './compliance.service.ts';
import type { DocumentService } from './documents.service.ts';
import {
  DocumentIdParams,
  DocumentReviewBody,
  DocumentView,
  DriverIdParams,
  DriverProfileView,
  LinkView,
  ReviewDocumentView,
  ReviewQueueQuery,
  SuspendBody,
  toDocumentView,
  toLinkView,
  toReviewDocumentView,
  UploadRequestBody,
  UploadView,
} from './documents.schemas.ts';

export interface DocumentRoutesDeps {
  readonly documents: DocumentService;
  readonly compliance: ComplianceService;
  readonly audit: AuditLog;
}

export function documentRoutes(deps: DocumentRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    const admin = requireRole(deps.audit, 'admin');

    app.post(
      '/drivers/documents',
      {
        preHandler: requireSignedIn(),
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
        schema: {
          summary: 'Start uploading a vetting document',
          body: UploadRequestBody,
          response: { 201: UploadView },
        },
      },
      async (request, reply) => {
        const principal = await app.authenticate(request);
        const { document, upload } = await deps.documents.requestUpload(
          principal,
          request.body,
          request.id,
        );
        return reply
          .status(201)
          .send({ document: toDocumentView(document), upload: toLinkView(upload) });
      },
    );

    app.post(
      '/drivers/documents/:id/uploaded',
      {
        preHandler: requireSignedIn(),
        schema: {
          summary: 'Confirm an upload finished',
          params: DocumentIdParams,
          response: { 200: DocumentView },
        },
      },
      async (request) =>
        toDocumentView(
          await deps.documents.confirmUpload(
            await app.authenticate(request),
            request.params.id,
            request.id,
          ),
        ),
    );

    app.get(
      '/drivers/documents/me',
      {
        preHandler: requireSignedIn(),
        schema: {
          summary: 'Your vetting documents and their review state',
          response: { 200: z.object({ items: z.array(DocumentView) }) },
        },
      },
      async (request) => ({
        items: (await deps.documents.mine(await app.authenticate(request))).map(toDocumentView),
      }),
    );

    app.get(
      '/admin/drivers/documents',
      {
        preHandler: admin,
        schema: {
          summary: 'Documents waiting for review',
          querystring: ReviewQueueQuery,
          response: { 200: z.object({ items: z.array(ReviewDocumentView) }) },
        },
      },
      async (request) => ({
        items: (await deps.documents.reviewQueue(request.query.limit)).map(toReviewDocumentView),
      }),
    );

    app.get(
      '/admin/drivers/:userId/documents',
      {
        preHandler: admin,
        schema: {
          summary: 'Every document of one driver or applicant',
          params: DriverIdParams,
          response: { 200: z.object({ items: z.array(ReviewDocumentView) }) },
        },
      },
      async (request) => ({
        items: (await deps.documents.forDriver(request.params.userId)).map(toReviewDocumentView),
      }),
    );

    app.post(
      '/admin/drivers/documents/:id/view-link',
      {
        preHandler: admin,
        schema: {
          summary: 'A one-minute link to look at a document',
          params: DocumentIdParams,
          response: { 200: LinkView },
        },
      },
      async (request, reply) => {
        const link = await deps.documents.viewLink(
          await app.authenticate(request),
          request.params.id,
          request.id,
        );
        return reply.header('cache-control', 'no-store').send(toLinkView(link));
      },
    );

    app.post(
      '/admin/drivers/documents/:id/review',
      {
        preHandler: admin,
        schema: {
          summary: 'Accept or reject a document after checking the original',
          params: DocumentIdParams,
          body: DocumentReviewBody,
          response: { 200: ReviewDocumentView },
        },
      },
      async (request) =>
        toReviewDocumentView(
          await deps.documents.review(
            await app.authenticate(request),
            request.params.id,
            request.body,
            request.id,
          ),
        ),
    );

    app.post(
      '/admin/drivers/:userId/reverified',
      {
        preHandler: admin,
        schema: {
          summary: 'Record the yearly in-person check',
          params: DriverIdParams,
          response: { 200: DriverProfileView },
        },
      },
      async (request) => {
        const profile = await deps.compliance.recordReverification(
          await app.authenticate(request),
          request.params.userId,
          request.id,
        );
        return { ...profile, suspensionReasons: [...profile.suspensionReasons] };
      },
    );

    app.post(
      '/admin/drivers/:userId/suspend',
      {
        preHandler: admin,
        schema: {
          summary: 'Suspend a driver at once; only staff can lift it',
          params: DriverIdParams,
          body: SuspendBody,
          response: { 200: DriverProfileView },
        },
      },
      async (request) => {
        const profile = await deps.compliance.suspend(
          await app.authenticate(request),
          request.params.userId,
          request.body.reason,
          request.id,
        );
        return { ...profile, suspensionReasons: [...profile.suspensionReasons] };
      },
    );

    app.post(
      '/admin/drivers/:userId/reinstate',
      {
        preHandler: admin,
        schema: {
          summary: 'Lift a staff suspension, if the driver is otherwise in good standing',
          params: DriverIdParams,
          response: { 200: DriverProfileView },
        },
      },
      async (request) => {
        const profile = await deps.compliance.reinstate(
          await app.authenticate(request),
          request.params.userId,
          request.id,
        );
        return { ...profile, suspensionReasons: [...profile.suspensionReasons] };
      },
    );
  };
}
