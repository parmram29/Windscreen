import { describe, expect, it } from 'vitest';
import {
  blankPaper,
  daysBetween,
  isIsoDate,
  paperExpiries,
  runAutomatedChecks,
  sameName,
  type CaseInput,
  type PaperKind,
  type PaperRecord,
} from '../src/index.ts';

const today = '2027-01-10';
const photo = { fileName: 'doc.jpg', mimeType: 'image/jpeg', sizeBytes: 250_000 };

function paper(kind: PaperKind, fields: Partial<PaperRecord> = {}): PaperRecord {
  return { ...blankPaper(kind), evidence: photo, ...fields };
}

/** A complete, valid application for an owned XL minibus. */
function valid(overrides: Partial<CaseInput> = {}): CaseInput {
  return {
    driverName: 'John Michael Smith',
    plateNumber: 'H 1234',
    vehicle: {
      make: 'Toyota',
      model: 'Noah',
      year: 2022,
      passengerSeats: 7,
      vehicleClass: 'standard',
    },
    ownership: 'owned',
    documents: [
      paper('vehicle_registration', {
        holderName: 'John Smith',
        plateNumber: 'H-1234',
        expiresOn: '2027-06-30',
        vehicle: { make: 'TOYOTA', model: 'noah', year: 2022 },
      }),
      paper('hire_insurance', {
        holderName: 'John M. Smith',
        plateNumber: 'H1234',
        expiresOn: '2027-09-30',
        coversHire: true,
      }),
      paper('driving_licence', { holderName: 'John Smith', expiresOn: '2030-02-01' }),
      paper('driver_photo'),
    ],
    ...overrides,
  };
}

const codes = (input: CaseInput, context = {}) =>
  runAutomatedChecks(input, today, context).findings.map((f) => `${f.code}:${f.kind ?? '-'}`);
const replace = (input: CaseInput, next: PaperRecord): CaseInput => ({
  ...input,
  documents: input.documents.map((d) => (d.kind === next.kind ? next : d)),
});
const get = (input: CaseInput, kind: PaperKind): PaperRecord =>
  input.documents.find((d) => d.kind === kind) ?? blankPaper(kind);

describe('dates and names', () => {
  it('accepts real dates only', () => {
    expect(isIsoDate('2027-02-28')).toBe(true);
    expect(isIsoDate('2027-02-30')).toBe(false);
    expect(isIsoDate('27-02-28')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });

  it('counts whole days either way', () => {
    expect(daysBetween('2027-01-10', '2027-01-11')).toBe(1);
    expect(daysBetween('2027-01-10', '2027-01-09')).toBe(-1);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
  });

  it('matches names that hold each other, and not strangers', () => {
    expect(sameName('John Smith', 'John Michael Smith')).toBe(true);
    expect(sameName('J. Smith', 'John Smith')).toBe(true);
    expect(sameName('josé  de la Cruz', 'Jose de la Cruz')).toBe(true);
    expect(sameName('John Smith', 'Mary Joseph')).toBe(false);
    expect(sameName('', 'John Smith')).toBe(false);
  });
});

describe('runAutomatedChecks', () => {
  it('passes a complete application and places the vehicle', () => {
    const report = runAutomatedChecks(valid(), today);
    expect(report.findings).toEqual([]);
    expect(report.ready).toBe(true);
    expect(report.tier).toBe('xl');
  });

  it('asks for the driver’s own details first', () => {
    const blank = valid({
      driverName: ' ',
      plateNumber: '',
      vehicle: { make: '', model: '', year: 0, passengerSeats: 0, vehicleClass: 'standard' },
    });
    const own = runAutomatedChecks(blank, today).findings.filter((f) => f.kind === null);
    expect(own.map((f) => f.message)).toEqual([
      'Enter your full name',
      'Enter the number plate on your vehicle',
      'Enter your vehicle’s make, model and year',
      'Enter how many passengers the vehicle seats, without you',
    ]);
  });

  it('asks for every missing paper by name', () => {
    const report = runAutomatedChecks({ ...valid(), documents: [] }, today);
    expect(report.findings.filter((f) => f.code === 'MISSING_DOCUMENT').map((f) => f.kind)).toEqual(
      ['vehicle_registration', 'hire_insurance', 'driving_licence', 'driver_photo'],
    );
    expect(report.ready).toBe(false);
  });

  it('treats a record with no photo as missing', () => {
    const input = replace(valid(), { ...get(valid(), 'hire_insurance'), evidence: null });
    expect(codes(input)).toContain('MISSING_DOCUMENT:hire_insurance');
  });

  it('asks for the owner’s permission only on a rented vehicle', () => {
    expect(codes(valid())).not.toContain('MISSING_DOCUMENT:owner_permission');
    expect(codes(valid({ ownership: 'rented' }))).toContain('MISSING_DOCUMENT:owner_permission');
  });

  it('rejects bad files', () => {
    const bad = (evidence: PaperRecord['evidence']) =>
      codes(replace(valid(), { ...get(valid(), 'driver_photo'), evidence }));
    expect(bad({ ...photo, mimeType: 'video/mp4' })).toContain('BAD_FILE_TYPE:driver_photo');
    expect(bad({ ...photo, sizeBytes: 0 })).toContain('FILE_EMPTY:driver_photo');
    expect(bad({ ...photo, sizeBytes: 20 * 1024 * 1024 })).toContain('FILE_TOO_LARGE:driver_photo');
    expect(bad({ ...photo, mimeType: 'application/pdf' })).toEqual([]);
  });

  it('wants every detail copied from a paper', () => {
    const input = replace(valid(), {
      ...get(valid(), 'hire_insurance'),
      expiresOn: null,
      coversHire: null,
    });
    expect(codes(input).filter((c) => c.startsWith('MISSING_DETAIL'))).toEqual([
      'MISSING_DETAIL:hire_insurance',
      'MISSING_DETAIL:hire_insurance',
    ]);
  });

  it('blocks expired papers and ones that lapse within the minimum', () => {
    const at = (expiresOn: string) =>
      codes(replace(valid(), { ...get(valid(), 'driving_licence'), expiresOn }));
    expect(at('2027-01-09')).toContain('DOCUMENT_EXPIRED:driving_licence');
    expect(at('2027-01-20')).toContain('EXPIRES_TOO_SOON:driving_licence');
    expect(at('2027-01-24')).toEqual([]);
  });

  it('rejects impossible and far-future dates', () => {
    const at = (expiresOn: string) =>
      codes(replace(valid(), { ...get(valid(), 'driving_licence'), expiresOn }));
    expect(at('2027-02-31')).toContain('BAD_DATE:driving_licence');
    expect(at('2099-01-01')).toContain('BAD_DATE:driving_licence');
  });

  it('blocks insurance that does not cover hire', () => {
    const input = replace(valid(), { ...get(valid(), 'hire_insurance'), coversHire: false });
    expect(codes(input)).toContain('INSURANCE_NOT_FOR_HIRE:hire_insurance');
  });

  it('names the paper whose plate disagrees', () => {
    const input = replace(valid(), { ...get(valid(), 'hire_insurance'), plateNumber: 'H 4321' });
    expect(runAutomatedChecks(input, today).findings).toEqual([
      expect.objectContaining({
        code: 'PLATE_MISMATCH',
        kind: 'hire_insurance',
        severity: 'blocker',
      }),
    ]);
  });

  it('applies the sign-up vehicle rules', () => {
    const old = valid({ vehicle: { ...valid().vehicle, year: 2005 } });
    expect(codes(old)).toEqual(
      expect.arrayContaining(['VEHICLE_MISMATCH:vehicle_registration', 'VEHICLE_TOO_OLD:-']),
    );
    const small = valid({ vehicle: { ...valid().vehicle, passengerSeats: 2 } });
    expect(codes(small)).toEqual(['TOO_FEW_SEATS:-']);
  });

  it('sends name differences and shared plates to a person without blocking', () => {
    const stranger = replace(valid(), { ...get(valid(), 'driving_licence'), holderName: 'Mary J' });
    const report = runAutomatedChecks(stranger, today, { platesInUse: new Set(['H1234']) });
    expect(report.ready).toBe(true);
    expect(report.findings.map((f) => [f.code, f.severity])).toEqual([
      ['PLATE_IN_USE', 'review'],
      ['NAME_MISMATCH', 'review'],
    ]);
  });

  it('flags insurance held by someone other than the registered owner', () => {
    const input = replace(valid(), { ...get(valid(), 'hire_insurance'), holderName: 'Acme Taxis' });
    expect(codes(input)).toContain('NAME_MISMATCH:hire_insurance');
  });

  it('reports no tier while something blocks', () => {
    const input = { ...valid(), documents: valid().documents.slice(1) };
    expect(runAutomatedChecks(input, today).tier).toBeNull();
  });
});

describe('paperExpiries', () => {
  it('lists the typed dates soonest first', () => {
    expect(paperExpiries(valid(), today).map((e) => [e.kind, e.daysLeft])).toEqual([
      ['vehicle_registration', 171],
      ['hire_insurance', 263],
      ['driving_licence', 1118],
    ]);
  });
});
