import { describe, expect, it } from 'vitest';
import { checkDriverForm, EMPTY_FORM, type DriverForm } from '../src/lib/driver-check.ts';

const TODAY = '2026-12-11';
const GOOD: DriverForm = {
  ...EMPTY_FORM,
  plate: 'H 1234',
  make: 'Toyota',
  model: 'Noah',
  year: '2018',
  seats: '6',
  regPlate: 'H-1234',
  regMake: 'toyota',
  regModel: 'Noah',
  regYear: '2018',
  coversHire: true,
  expiresOn: '2027-06-01',
};
const state = (form: DriverForm, code: string) =>
  checkDriverForm(form, TODAY).rules.find((r) => r.code === code)?.state;

describe('checkDriverForm', () => {
  it('shows nothing as failed on an empty form', () => {
    const { rules, tier } = checkDriverForm(EMPTY_FORM, TODAY);
    expect(rules.every((r) => r.state === 'waiting')).toBe(true);
    expect(tier).toBeNull();
  });

  it('passes a complete, valid application and names the tier', () => {
    const result = checkDriverForm(GOOD, TODAY);
    expect(result.rules.every((r) => r.state === 'pass')).toBe(true);
    expect(result.tier).toBe('xl');
  });

  it('fails the plate rule only once both plates are typed', () => {
    expect(state({ ...GOOD, regPlate: '' }, 'PLATE_MISMATCH')).toBe('waiting');
    expect(state({ ...GOOD, regPlate: 'H 9999' }, 'PLATE_MISMATCH')).toBe('fail');
  });

  it('fails expired insurance and insurance that does not cover hire', () => {
    expect(state({ ...GOOD, expiresOn: '2026-12-10' }, 'INSURANCE_EXPIRED')).toBe('fail');
    expect(state({ ...GOOD, coversHire: false }, 'INSURANCE_NOT_FOR_HIRE')).toBe('fail');
  });

  it('asks for the owner’s permission only for a rented vehicle', () => {
    expect(
      checkDriverForm(GOOD, TODAY).rules.some((r) => r.code === 'OWNER_PERMISSION_MISSING'),
    ).toBe(false);
    const rented = { ...GOOD, rented: true };
    expect(state(rented, 'OWNER_PERMISSION_MISSING')).toBe('fail');
    expect(state({ ...rented, permission: true }, 'OWNER_PERMISSION_MISSING')).toBe('pass');
  });

  it('applies the age and seat limits', () => {
    expect(state({ ...GOOD, year: '2005', regYear: '2005' }, 'VEHICLE_TOO_OLD')).toBe('fail');
    expect(state({ ...GOOD, seats: '2' }, 'TOO_FEW_SEATS')).toBe('fail');
    expect(checkDriverForm({ ...GOOD, seats: '4' }, TODAY).tier).toBe('standard');
    expect(
      checkDriverForm(
        { ...GOOD, seats: '4', vehicleClass: 'luxury', year: '2024', regYear: '2024' },
        TODAY,
      ).tier,
    ).toBe('deluxe');
  });

  it('treats non-numeric years and seats as not typed yet', () => {
    expect(state({ ...GOOD, year: 'abc' }, 'VEHICLE_MISMATCH')).toBe('waiting');
    expect(state({ ...GOOD, seats: '' }, 'TOO_FEW_SEATS')).toBe('waiting');
  });
});
