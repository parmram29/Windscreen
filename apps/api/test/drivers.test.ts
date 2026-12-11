import { generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUDIENCE, createTestApp, ISSUER, type TestApp } from './harness.ts';
import { decide, vetDocuments } from './flows.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const application = {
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
};

const asUser = async (sub: string, roles: string[] = ['rider']) => ({
  authorization: `Bearer ${await t.tokens.sign({ sub, roles })}`,
});

const apply = async (headers: Record<string, string>, body: object = application) =>
  t.app.inject({ method: 'POST', url: '/v1/drivers/applications', headers, payload: body });

describe('authentication', () => {
  it('requires a bearer token', async () => {
    const res = await apply({});
    expect(res.statusCode).toBe(401);
  });

  it.each([
    ['another issuer', { issuer: 'https://evil.example' }],
    ['another audience', { audience: 'someone-else' }],
    ['an expired token', { expiresIn: '-1m' }],
  ])('rejects %s', async (_label, overrides) => {
    const token = await t.tokens.sign({ sub: 'u1' }, overrides);
    expect((await apply({ authorization: `Bearer ${token}` })).statusCode).toBe(401);
  });

  it('rejects a token signed with a key it does not trust', async () => {
    const { privateKey } = await generateKeyPair('ES256');
    const forged = await new SignJWT({ app_metadata: { roles: ['admin'] } })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
      .setSubject('attacker')
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime('5m')
      .sign(privateKey);
    expect((await apply({ authorization: `Bearer ${forged}` })).statusCode).toBe(401);
  });

  it('rejects unsigned tokens (alg "none")', async () => {
    const encode = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${encode({ alg: 'none' })}.${encode({ sub: 'x', iss: ISSUER, aud: AUDIENCE, exp: 9_999_999_999 })}.`;
    expect((await apply({ authorization: `Bearer ${unsigned}` })).statusCode).toBe(401);
  });
});

describe('driver sign-up', () => {
  it('accepts an eligible application and places it in a tier', async () => {
    const res = await apply(await asUser('driver-1'));
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      status: 'pending',
      eligible: true,
      tier: 'standard',
      problems: [],
    });
    expect(res.json()).not.toHaveProperty('userId');
    expect(await t.auditActions()).toEqual(['driver_application.submitted']);
  });

  it('allows only one application waiting for review per person', async () => {
    const headers = await asUser('driver-1');
    expect((await apply(headers)).statusCode).toBe(201);
    expect((await apply(headers)).statusCode).toBe(409);
  });

  it('explains why an application fails and does not store it', async () => {
    const res = await apply(await asUser('driver-2'), {
      ...application,
      insurance: { coversHire: false, expiresOn: '2027-12-31' },
      ownerPermissionProvided: false,
    });
    expect(res.statusCode).toBe(422);
    expect((res.json().errors as { path: string }[]).map((e) => e.path)).toEqual([
      'INSURANCE_NOT_FOR_HIRE',
      'OWNER_PERMISSION_MISSING',
    ]);
    const mine = await t.app.inject({
      method: 'GET',
      url: '/v1/drivers/applications/me',
      headers: await asUser('driver-2'),
    });
    expect(mine.statusCode).toBe(404);
  });

  it('ignores attempts to set the status or owner', async () => {
    const res = await apply(await asUser('driver-3'), {
      ...application,
      status: 'approved',
      userId: 'someone',
    });
    expect(res.statusCode).toBe(400);
  });

  it('shows each person only their own application', async () => {
    await apply(await asUser('driver-1'));
    const other = await t.app.inject({
      method: 'GET',
      url: '/v1/drivers/applications/me',
      headers: await asUser('driver-9'),
    });
    expect(other.statusCode).toBe(404);
  });
});

describe('staff review', () => {
  it('keeps the review queue to admins and records refusals', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/drivers/applications',
      headers: await asUser('driver-1', ['driver', 'rider']),
    });
    expect(res.statusCode).toBe(403);
    expect(await t.auditActions()).toEqual(['access.denied']);
  });

  it('lets an admin approve a pending application once', async () => {
    const submitted = (await apply(await asUser('driver-1'))).json();
    const admin = await asUser('staff-1', ['admin']);

    const queue = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/drivers/applications',
      headers: admin,
    });
    expect(queue.json().items).toHaveLength(1);
    expect(queue.json().items[0].application.plateNumber).toBe('H 1234');

    const approve = () => decide(t, submitted.id as string, 'approved');

    // Approval waits until staff have accepted every required document.
    const blocked = await approve();
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json<{ errors: { path: string }[] }>().errors.map((e) => e.path)).toEqual([
      'driving_licence',
      'vehicle_registration',
      'hire_insurance',
      'driver_photo',
      'owner_permission',
    ]);

    await vetDocuments(t, 'driver-1');
    const first = await approve();
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      status: 'approved',
      decisionReason: 'Documents checked in person',
    });
    expect((await approve()).statusCode).toBe(404);

    expect((await t.auditActions()).filter((a) => a.startsWith('driver_application.'))).toEqual([
      'driver_application.submitted',
      'driver_application.approval_blocked',
      'driver_application.approved',
      'driver_application.approved',
    ]);
  });

  it('does not let staff decide their own application', async () => {
    const staff = await asUser('staff-1', ['admin', 'rider']);
    const own = (await apply(staff)).json();
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/applications/${own.id as string}/decision`,
      headers: staff,
      payload: { status: 'approved', reason: 'Looks fine' },
    });
    expect(res.statusCode).toBe(403);
    expect(
      (
        await t.app.inject({ method: 'GET', url: '/v1/drivers/applications/me', headers: staff })
      ).json(),
    ).toMatchObject({ status: 'pending' });
    expect(await t.auditActions()).toEqual([
      'driver_application.submitted',
      'driver_application.approved',
    ]);
  });

  it('validates the application id', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/drivers/applications/not-a-uuid/decision',
      headers: await asUser('staff-1', ['admin']),
      payload: { status: 'rejected', reason: 'x' },
    });
    expect(res.statusCode).toBe(400);
  });
});
