import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalDocumentStore } from '../src/infra/storage/local-document-store.ts';
import { asUser, sha256 } from './flows.ts';
import { createTestApp, NOW, type TestApp } from './harness.ts';

/** The real upload flow against signed links on local disk: what the web app does in development. */
describe('local document store', () => {
  let t: TestApp;
  let dir: string;
  const base = 'http://localhost:3000/api/v1/dev-storage';
  const path = (url: string): string => url.replace(/^.*\/v1/, '/v1');

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'windscreen-store-'));
    t = await createTestApp({
      localStore: new LocalDocumentStore({
        dir,
        publicUrl: base,
        secret: 'a-test-secret-that-is-at-least-32-characters',
        now: () => NOW,
      }),
    });
  });
  afterAll(async () => {
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });

  const slot = async (content: string) =>
    (
      await t.app.inject({
        method: 'POST',
        url: '/v1/drivers/documents',
        headers: await asUser(t, 'driver-1'),
        payload: {
          kind: 'driving_licence',
          contentType: 'image/jpeg',
          sizeBytes: content.length,
          sha256: sha256(content),
        },
      })
    ).json<{
      document: { id: string };
      upload: { url: string; headers: Record<string, string> };
    }>();

  it('takes an upload, confirms it, and lets staff view exactly that file', async () => {
    const content = 'pretend this is a jpeg';
    const { document, upload } = await slot(content);
    expect(upload.url.startsWith(base)).toBe(true);

    const put = await t.app.inject({
      method: 'PUT',
      url: path(upload.url),
      headers: upload.headers,
      payload: Buffer.from(content),
    });
    expect(put.statusCode).toBe(200);

    const confirmed = await t.app.inject({
      method: 'POST',
      url: `/v1/drivers/documents/${document.id}/uploaded`,
      headers: await asUser(t, 'driver-1'),
    });
    expect(confirmed.json()).toMatchObject({ status: 'pending_review' });

    const link = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/documents/${document.id}/view-link`,
      headers: await asUser(t, 'staff-1', ['admin']),
    });
    const view = await t.app.inject({ method: 'GET', url: path(link.json<{ url: string }>().url) });
    expect(view.statusCode).toBe(200);
    expect(view.body).toBe(content);
    expect(view.headers['content-type']).toBe('image/jpeg');
    expect(view.headers['x-content-type-options']).toBe('nosniff');
  });

  it('refuses a different file than the one the link was signed for', async () => {
    const { upload } = await slot('the declared file');
    const swapped = await t.app.inject({
      method: 'PUT',
      url: path(upload.url),
      headers: upload.headers,
      payload: Buffer.from('another file!!!!'),
    });
    expect(swapped.statusCode).toBe(400);
  });

  it('refuses a tampered or expired link, and a view link used to upload', async () => {
    const { upload } = await slot('abc');
    const tampered = path(upload.url).replace(/sig=[0-9a-f]+/, 'sig=00');
    expect(
      (
        await t.app.inject({
          method: 'PUT',
          url: tampered,
          headers: upload.headers,
          payload: 'abc',
        })
      ).statusCode,
    ).toBe(403);
    const longer = path(upload.url).replace(/exp=\d+/, 'exp=9999999999');
    expect(
      (await t.app.inject({ method: 'PUT', url: longer, headers: upload.headers, payload: 'abc' }))
        .statusCode,
    ).toBe(403);
    const asGet = path(upload.url).replace('m=PUT', 'm=GET');
    expect((await t.app.inject({ method: 'GET', url: asGet })).statusCode).toBe(403);
  });
});
