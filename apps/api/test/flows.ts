import { createHash } from 'node:crypto';
import { requiredDocuments, type DocumentKind } from '@windscreen/domain';
import { expect } from 'vitest';
import type { TestApp } from './harness.ts';

/** Shared steps for tests that need a vetted driver. */

export const driverApplication = {
  plateNumber: 'H 1234',
  vehicle: {
    make: 'BYD',
    model: 'Dolphin',
    year: 2024,
    passengerSeats: 4,
    vehicleClass: 'standard',
  },
  registration: { plateNumber: 'H-1234', make: 'BYD', model: 'Dolphin', year: 2024 },
  insurance: { coversHire: true, expiresOn: '2027-12-31' },
  ownership: 'rented',
  ownerPermissionProvided: true,
} as const;

/** Expiry dates a reviewer reads off each document in these tests. */
export const EXPIRIES: Partial<Record<DocumentKind, string>> = {
  driving_licence: '2029-03-01',
  vehicle_registration: '2027-09-30',
  hire_insurance: '2027-12-31',
};

export async function asUser(
  t: TestApp,
  sub: string,
  roles: string[] = ['rider'],
): Promise<Record<string, string>> {
  return { authorization: `Bearer ${await t.tokens.sign({ sub, roles })}` };
}

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Opens an upload slot, puts the file in the fake bucket and confirms it. Returns the id. */
export async function uploadDocument(t: TestApp, sub: string, kind: DocumentKind): Promise<string> {
  const content = `${sub}-${kind}`;
  const slot = await t.app.inject({
    method: 'POST',
    url: '/v1/drivers/documents',
    headers: await asUser(t, sub),
    payload: {
      kind,
      contentType: 'image/jpeg',
      sizeBytes: content.length,
      sha256: sha256(content),
    },
  });
  expect(slot.statusCode).toBe(201);
  const id = slot.json<{ document: { id: string } }>().document.id;
  t.store.objects.set(`driver-documents/${id}`, {
    contentType: 'image/jpeg',
    sizeBytes: content.length,
    sha256: sha256(content),
  });
  const confirmed = await t.app.inject({
    method: 'POST',
    url: `/v1/drivers/documents/${id}/uploaded`,
    headers: await asUser(t, sub),
  });
  expect(confirmed.statusCode).toBe(200);
  return id;
}

export async function reviewDocument(
  t: TestApp,
  id: string,
  body: { status: 'accepted' | 'rejected'; expiresOn?: string; note?: string },
) {
  return t.app.inject({
    method: 'POST',
    url: `/v1/admin/drivers/documents/${id}/review`,
    headers: await asUser(t, 'staff-1', ['admin']),
    payload: { note: 'Checked against the original', ...body },
  });
}

/** Uploads and accepts every document the application needs. */
export async function vetDocuments(t: TestApp, sub: string): Promise<void> {
  for (const kind of requiredDocuments(driverApplication.ownership)) {
    const id = await uploadDocument(t, sub, kind);
    const expiresOn = EXPIRIES[kind];
    const res = await reviewDocument(t, id, {
      status: 'accepted',
      ...(expiresOn === undefined ? {} : { expiresOn }),
    });
    expect(res.statusCode).toBe(200);
  }
}

export async function decide(t: TestApp, applicationId: string, status: 'approved' | 'rejected') {
  return t.app.inject({
    method: 'POST',
    url: `/v1/admin/drivers/applications/${applicationId}/decision`,
    headers: await asUser(t, 'staff-1', ['admin']),
    payload: { status, reason: 'Documents checked in person' },
  });
}

/** Takes a user all the way to an approved, active driver. */
export async function approveDriver(
  t: TestApp,
  sub: string,
  application: object = driverApplication,
): Promise<void> {
  const applied = await t.app.inject({
    method: 'POST',
    url: '/v1/drivers/applications',
    headers: await asUser(t, sub),
    payload: application,
  });
  expect(applied.statusCode).toBe(201);
  await vetDocuments(t, sub);
  const approved = await decide(t, applied.json<{ id: string }>().id, 'approved');
  expect(approved.statusCode).toBe(200);
}
