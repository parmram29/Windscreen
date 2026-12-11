import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UnconfiguredDocumentStore } from '../src/modules/drivers/document-store.ts';
import { createTestApp, type TestApp } from './harness.ts';
import { approveDriver, asUser, reviewDocument, sha256, uploadDocument } from './flows.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const slot = async (sub: string, payload: object) =>
  t.app.inject({
    method: 'POST',
    url: '/v1/drivers/documents',
    headers: await asUser(t, sub),
    payload,
  });

const goodSlot = {
  kind: 'driving_licence',
  contentType: 'image/png',
  sizeBytes: 5,
  sha256: sha256('hello'),
};

describe('document uploads', () => {
  it('hands out a short-lived upload link and keeps the storage key private', async () => {
    const res = await slot('driver-1', goodSlot);
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.upload).toMatchObject({ method: 'PUT', headers: { 'content-type': 'image/png' } });
    expect(body.document).toMatchObject({ kind: 'driving_licence', status: 'awaiting_upload' });
    expect(JSON.stringify(body.document)).not.toContain('driver-documents/');
    expect(await t.auditActions()).toEqual(['driver_document.upload_requested']);
  });

  it.each([
    ['a file type outside the allowlist', { contentType: 'image/svg+xml' }],
    ['a file over 10 MB', { sizeBytes: 10 * 1024 * 1024 + 1 }],
    ['a checksum that is not SHA-256 hex', { sha256: 'abc' }],
    ['an unknown document kind', { kind: 'passport' }],
    ['a client-chosen storage key', { storageKey: '../../etc/passwd' }],
  ])('refuses %s', async (_label, change) => {
    expect((await slot('driver-1', { ...goodSlot, ...change })).statusCode).toBe(400);
  });

  it('answers 503 while no storage provider is configured', async () => {
    await t.close();
    t = await createTestApp({ store: new UnconfiguredDocumentStore() });
    const res = await slot('driver-1', goodSlot);
    expect(res.statusCode).toBe(503);
    expect(res.json().type).toBe('urn:windscreen:NOT_AVAILABLE');
  });

  it('only accepts the exact file that was declared', async () => {
    const id = (await slot('driver-1', goodSlot)).json().document.id as string;
    const confirm = async (sub = 'driver-1') =>
      t.app.inject({
        method: 'POST',
        url: `/v1/drivers/documents/${id}/uploaded`,
        headers: await asUser(t, sub),
      });

    expect((await confirm()).json().detail).toBe('The file has not arrived yet');
    t.store.objects.set(`driver-documents/${id}`, {
      contentType: 'image/png',
      sizeBytes: 5,
      sha256: sha256('swapped'),
    });
    expect((await confirm()).statusCode).toBe(422);
    expect((await confirm('someone-else')).statusCode).toBe(404);

    t.store.objects.set(`driver-documents/${id}`, {
      contentType: 'image/png',
      sizeBytes: 5,
      sha256: sha256('hello'),
    });
    expect((await confirm()).json().status).toBe('pending_review');
    expect((await confirm()).statusCode).toBe(409);
  });

  it('shows a driver only their own documents', async () => {
    await uploadDocument(t, 'driver-1', 'driver_photo');
    const mine = async (sub: string): Promise<unknown[]> =>
      (
        await t.app.inject({
          method: 'GET',
          url: '/v1/drivers/documents/me',
          headers: await asUser(t, sub),
        })
      ).json<{ items: unknown[] }>().items;
    expect(await mine('driver-1')).toHaveLength(1);
    expect(await mine('driver-2')).toHaveLength(0);
  });
});

describe('document review', () => {
  it('is for staff only', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/drivers/documents',
      headers: await asUser(t, 'driver-1', ['driver']),
    });
    expect(res.statusCode).toBe(403);
  });

  it('gives staff a one-minute viewing link and records every view', async () => {
    const id = await uploadDocument(t, 'driver-1', 'hire_insurance');
    const admin = await asUser(t, 'staff-1', ['admin']);
    const queue = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/drivers/documents',
      headers: admin,
    });
    expect(queue.json().items).toMatchObject([
      { id, userId: 'driver-1', status: 'pending_review' },
    ]);

    const link = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/documents/${id}/view-link`,
      headers: admin,
    });
    expect(link.statusCode).toBe(200);
    expect(link.headers['cache-control']).toBe('no-store');
    expect(await t.auditActions()).toContain('driver_document.viewed');
  });

  it('needs the expiry date read off licences, registrations and insurance', async () => {
    const id = await uploadDocument(t, 'driver-1', 'hire_insurance');
    const missing = await reviewDocument(t, id, { status: 'accepted' });
    expect(missing.statusCode).toBe(422);
    expect(missing.json().errors[0].path).toBe('expiresOn');

    const lapsed = await reviewDocument(t, id, { status: 'accepted', expiresOn: '2027-01-04' });
    expect(lapsed.statusCode).toBe(422);

    const ok = await reviewDocument(t, id, { status: 'accepted', expiresOn: '2027-06-30' });
    expect(ok.json()).toMatchObject({ status: 'accepted', expiresOn: '2027-06-30' });
    expect((await reviewDocument(t, id, { status: 'rejected' })).statusCode).toBe(404);
  });

  it('passes the reason for a rejection back to the driver', async () => {
    const id = await uploadDocument(t, 'driver-1', 'driver_photo');
    await reviewDocument(t, id, {
      status: 'rejected',
      note: 'Face not visible; retake in daylight',
    });
    const mine = await t.app.inject({
      method: 'GET',
      url: '/v1/drivers/documents/me',
      headers: await asUser(t, 'driver-1'),
    });
    expect(mine.json().items[0]).toMatchObject({
      status: 'rejected',
      reviewNote: 'Face not visible; retake in daylight',
    });
  });
});

describe('ongoing compliance', () => {
  const openRequests = async (sub: string) =>
    t.app.inject({
      method: 'GET',
      url: '/v1/driver/ride-requests',
      headers: await asUser(t, sub),
    });

  it('suspends a driver when a document lapses and reinstates them on renewal', async () => {
    await approveDriver(t, 'driver-1');
    expect((await openRequests('driver-1')).statusCode).toBe(200);

    // The registration in the test documents runs out on 30 September 2027.
    t.setNow(new Date('2027-10-01T12:00:00Z'));
    const report = await t.compliance.sweep('test');
    expect(report).toMatchObject({ checked: 1, suspended: ['driver-1'], reinstated: [] });
    expect((await openRequests('driver-1')).statusCode).toBe(422);
    expect(await t.auditActions()).toContain('driver.suspended');

    // Running again changes nothing.
    expect((await t.compliance.sweep('test')).suspended).toEqual([]);

    const renewed = await uploadDocument(t, 'driver-1', 'vehicle_registration');
    await reviewDocument(t, renewed, { status: 'accepted', expiresOn: '2028-09-30' });
    expect((await openRequests('driver-1')).statusCode).toBe(200);
    expect(await t.auditActions()).toContain('driver.reinstated');
  });

  it('warns about documents close to expiry without suspending', async () => {
    await approveDriver(t, 'driver-1');
    t.setNow(new Date('2027-09-15T12:00:00Z'));
    expect(await t.compliance.sweep('test')).toMatchObject({
      suspended: [],
      expiringSoon: ['driver-1'],
    });
  });

  it('records the yearly in-person check', async () => {
    await approveDriver(t, 'driver-1');
    t.setNow(new Date('2027-08-01T12:00:00Z'));
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/drivers/driver-1/reverified',
      headers: await asUser(t, 'staff-1', ['admin']),
    });
    expect(res.json()).toMatchObject({ status: 'active', verifiedOn: '2027-08-01' });
    const unknown = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/drivers/nobody/reverified',
      headers: await asUser(t, 'staff-1', ['admin']),
    });
    expect(unknown.statusCode).toBe(404);
  });

  const admin = (sub = 'staff-1') => asUser(t, sub, ['admin', 'rider']);
  const staffAction = async (action: string, sub: string, by = 'staff-1', payload?: object) =>
    t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/${sub}/${action}`,
      headers: await admin(by),
      ...(payload === undefined ? {} : { payload }),
    });

  it('lets staff suspend a driver, which only staff can lift', async () => {
    await approveDriver(t, 'driver-1');
    const suspended = await staffAction('suspend', 'driver-1', 'staff-1', {
      reason: 'Complaint under investigation',
    });
    expect(suspended.json()).toMatchObject({
      status: 'suspended',
      suspendedBy: 'staff',
      suspensionReasons: [{ code: 'SUSPENDED_BY_STAFF', message: 'Complaint under investigation' }],
    });
    expect((await openRequests('driver-1')).statusCode).toBe(422);

    // The daily check finds nothing wrong with the documents but leaves the suspension alone.
    expect((await t.compliance.sweep('test')).reinstated).toEqual([]);
    expect((await openRequests('driver-1')).statusCode).toBe(422);

    const reinstated = await staffAction('reinstate', 'driver-1');
    expect(reinstated.json()).toMatchObject({ status: 'active', suspendedBy: null });
    expect((await openRequests('driver-1')).statusCode).toBe(200);
    expect((await staffAction('reinstate', 'driver-1')).statusCode).toBe(404);
  });

  it('keeps a reinstated driver off the road while a document has lapsed', async () => {
    await approveDriver(t, 'driver-1');
    await staffAction('suspend', 'driver-1', 'staff-1', { reason: 'Checking a complaint' });
    t.setNow(new Date('2027-10-01T12:00:00Z'));
    const res = await staffAction('reinstate', 'driver-1');
    expect(res.json()).toMatchObject({ status: 'suspended', suspendedBy: 'compliance' });
    expect(res.json().suspensionReasons[0].code).toBe('DOCUMENT_EXPIRED');
  });

  it('does not let staff act on their own driver record or documents', async () => {
    await approveDriver(t, 'staff-2');
    for (const action of ['suspend', 'reinstate', 'reverified']) {
      const res = await staffAction(action, 'staff-2', 'staff-2', { reason: 'x' });
      expect(res.statusCode).toBe(403);
    }
    const own = await uploadDocument(t, 'staff-2', 'driving_licence');
    const review = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/documents/${own}/review`,
      headers: await admin('staff-2'),
      payload: { status: 'accepted', expiresOn: '2030-01-01', note: 'Mine' },
    });
    expect(review.statusCode).toBe(403);
  });

  it('keeps people who are not approved drivers away from ride requests', async () => {
    expect((await openRequests('rider-1')).statusCode).toBe(422);
  });
});
