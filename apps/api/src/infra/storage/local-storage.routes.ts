import { createHash } from 'node:crypto';
import { DOCUMENT_UPLOAD_POLICY } from '@windscreen/domain';
import { z } from 'zod';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { LocalDocumentStore } from './local-document-store.ts';

const Params = z.strictObject({ token: z.string().min(1).max(400) });
const Query = z.record(z.string(), z.string());

/**
 * The two links LocalDocumentStore hands out: PUT to upload one declared file, GET to view it.
 * There is no sign-in here; the signed query string is the permission, as with a bucket's links.
 * Registered only when the local store is switched on, never in production.
 */
export function localStorageRoutes(store: LocalDocumentStore) {
  return async (app: FastifyZodInstance): Promise<void> => {
    app.addContentTypeParser(
      [...DOCUMENT_UPLOAD_POLICY.contentTypes],
      { parseAs: 'buffer', bodyLimit: DOCUMENT_UPLOAD_POLICY.maxBytes },
      (_request, body, done) => {
        done(null, body);
      },
    );

    app.put(
      '/dev-storage/:token',
      {
        bodyLimit: DOCUMENT_UPLOAD_POLICY.maxBytes,
        schema: { params: Params, querystring: Query, hide: true },
      },
      async (request, reply) => {
        const claims = store.verify(request.params.token, request.query);
        if (claims?.method !== 'PUT') return reply.status(403).send({ title: 'Link not valid' });
        const body = request.body;
        const bytes = Buffer.isBuffer(body) ? body : null;
        const type = (request.headers['content-type'] ?? '').split(';')[0]?.trim();
        const sha = bytes === null ? '' : createHash('sha256').update(bytes).digest('hex');
        // The link was signed for one file: refuse anything else, as a bucket would.
        if (
          bytes === null ||
          type !== claims.contentType ||
          bytes.length !== claims.sizeBytes ||
          sha !== claims.sha256
        ) {
          return reply.status(400).send({ title: 'The file does not match what was declared' });
        }
        await store.write(claims.key, bytes, claims.contentType);
        return reply.status(200).send({ stored: true });
      },
    );

    app.get(
      '/dev-storage/:token',
      { schema: { params: Params, querystring: Query, hide: true } },
      async (request, reply) => {
        const claims = store.verify(request.params.token, request.query);
        if (claims?.method !== 'GET') return reply.status(403).send({ title: 'Link not valid' });
        const file = await store.read(claims.key);
        if (file === null) return reply.status(404).send({ title: 'Not found' });
        return reply
          .header('content-type', file.contentType)
          .header('content-disposition', 'inline')
          .header('cache-control', 'no-store')
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', "sandbox; default-src 'none'")
          .send(file.bytes);
      },
    );
  };
}
