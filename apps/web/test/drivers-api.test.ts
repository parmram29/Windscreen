import { describe, expect, it } from 'vitest';
import { toApplicationBody } from '../src/lib/drivers-api.ts';
import { EMPTY_DOC, EMPTY_VERIFY, type VerifyForm } from '../src/lib/verification-form.ts';

const form: VerifyForm = {
  ...EMPTY_VERIFY,
  driverName: 'Ada Charles',
  plateNumber: ' H 1234 ',
  make: 'Toyota',
  model: 'Hiace',
  year: '2019',
  seats: '14',
  docs: {
    vehicle_registration: {
      ...EMPTY_DOC,
      plateNumber: 'H 1234',
      make: 'Toyota ',
      model: 'Hiace',
      year: '2019',
    },
    hire_insurance: { ...EMPTY_DOC, coversHire: true, expiresOn: '2027-03-01' },
  },
};

describe('toApplicationBody', () => {
  it('maps what was typed onto the API application, trimmed and numeric', () => {
    expect(toApplicationBody(form, false)).toEqual({
      plateNumber: 'H 1234',
      vehicle: {
        make: 'Toyota',
        model: 'Hiace',
        year: 2019,
        passengerSeats: 14,
        vehicleClass: 'standard',
      },
      registration: { plateNumber: 'H 1234', make: 'Toyota', model: 'Hiace', year: 2019 },
      insurance: { coversHire: true, expiresOn: '2027-03-01' },
      ownership: 'owned',
      ownerPermissionProvided: false,
    });
  });

  it('only reports owner permission for a rented vehicle', () => {
    expect(toApplicationBody(form, true).ownerPermissionProvided).toBe(false);
    expect(toApplicationBody({ ...form, rented: true }, true).ownerPermissionProvided).toBe(true);
    expect(toApplicationBody({ ...form, rented: true }, false).ownerPermissionProvided).toBe(false);
  });

  it('treats an unanswered insurance question as not covering hire', () => {
    const unanswered = { ...form, docs: { ...form.docs, hire_insurance: { ...EMPTY_DOC } } };
    expect(toApplicationBody(unanswered, false).insurance.coversHire).toBe(false);
  });

  it('marks luxury vehicles', () => {
    expect(toApplicationBody({ ...form, luxury: true }, false).vehicle.vehicleClass).toBe('luxury');
  });
});

describe('reading lists from the API', () => {
  it('unwraps the items the API wraps its lists in', async () => {
    const { getMyDocuments, getReviewApplications, getReviewDocuments } =
      await import('../src/lib/drivers-api.ts');
    const item = { id: 'a' };
    const original = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ items: [item] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )) as typeof fetch;
    try {
      expect(await getMyDocuments()).toEqual([item]);
      expect(await getReviewDocuments()).toEqual([item]);
      expect(await getReviewApplications()).toEqual([item]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('reads a missing application as none, not as an error', async () => {
    const { getMyApplication } = await import('../src/lib/drivers-api.ts');
    const original = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: 'You have not applied to drive yet' }), {
          status: 404,
        }),
      )) as typeof fetch;
    try {
      expect(await getMyApplication()).toBeNull();
    } finally {
      globalThis.fetch = original;
    }
  });
});
