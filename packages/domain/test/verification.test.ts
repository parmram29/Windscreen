import { describe, expect, it } from 'vitest';
import {
  blankDocument,
  daysBetween,
  decideCase,
  expiries,
  isIsoDate,
  newCase,
  REVIEW_CHECKLIST,
  remindersDue,
  reopenCase,
  runAutomatedChecks,
  sameName,
  standing,
  submitCase,
  type CaseInput,
  type DocumentKind,
  type DocumentRecord,
  type VerificationCase,
} from '../src/index.ts';

const today = '2027-01-10';
const photo = { fileName: 'doc.jpg', mimeType: 'image/jpeg', sizeBytes: 250_000 };

function doc(kind: DocumentKind, fields: Partial<DocumentRecord> = {}): DocumentRecord {
  return { ...blankDocument(kind), evidence: photo, ...fields };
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
      doc('registration', {
        holderName: 'John Smith',
        plateNumber: 'H-1234',
        vehicle: { make: 'TOYOTA', model: 'noah', year: 2022 },
      }),
      doc('insurance', {
        holderName: 'John M. Smith',
        plateNumber: 'H1234',
        expiresOn: '2027-09-30',
        coversHire: true,
      }),
      doc('inspection', { plateNumber: 'H 1234', issuedOn: '2026-12-01', expiresOn: '2027-05-31' }),
      doc('licence_decal', { plateNumber: 'H 1234', expiresOn: '2027-06-30' }),
      doc('driver_licence', { holderName: 'John Smith', expiresOn: '2030-02-01' }),
      doc('vehicle_photo', { plateNumber: 'h 1234' }),
    ],
    ...overrides,
  };
}

const codes = (input: CaseInput, context = {}) =>
  runAutomatedChecks(input, today, context).findings.map((f) => `${f.code}:${f.kind ?? '-'}`);

const without = (input: CaseInput, kind: DocumentKind): CaseInput => ({
  ...input,
  documents: input.documents.filter((d) => d.kind !== kind),
});

const replace = (input: CaseInput, next: DocumentRecord): CaseInput => ({
  ...input,
  documents: input.documents.map((d) => (d.kind === next.kind ? next : d)),
});

const get = (input: CaseInput, kind: DocumentKind): DocumentRecord =>
  input.documents.find((d) => d.kind === kind) ?? blankDocument(kind);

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

  it('asks for every missing document by name', () => {
    const report = runAutomatedChecks({ ...valid(), documents: [] }, today);
    const missing = report.findings.filter((f) => f.code === 'MISSING_DOCUMENT');
    expect(missing.map((f) => f.kind)).toEqual([
      'registration',
      'insurance',
      'inspection',
      'licence_decal',
      'driver_licence',
      'vehicle_photo',
    ]);
    expect(report.ready).toBe(false);
  });

  it('asks for the driver’s own details before anything else', () => {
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
    expect(own.every((f) => f.code === 'MISSING_DETAIL' && f.severity === 'blocker')).toBe(true);
  });

  it('treats a record with no photo as missing', () => {
    const input = replace(valid(), { ...get(valid(), 'insurance'), evidence: null });
    expect(codes(input)).toContain('MISSING_DOCUMENT:insurance');
  });

  it('asks for the owner’s permission only on a rented vehicle', () => {
    expect(codes(valid())).not.toContain('MISSING_DOCUMENT:owner_permission');
    expect(codes(valid({ ownership: 'rented' }))).toContain('MISSING_DOCUMENT:owner_permission');
  });

  it('rejects bad files', () => {
    const bad = (evidence: DocumentRecord['evidence']) =>
      codes(replace(valid(), { ...get(valid(), 'inspection'), evidence }));
    expect(bad({ ...photo, mimeType: 'video/mp4' })).toContain('BAD_FILE_TYPE:inspection');
    expect(bad({ ...photo, sizeBytes: 0 })).toContain('FILE_EMPTY:inspection');
    expect(bad({ ...photo, sizeBytes: 20 * 1024 * 1024 })).toContain('FILE_TOO_LARGE:inspection');
    expect(bad({ ...photo, mimeType: 'application/pdf' })).toEqual([]);
  });

  it('wants every detail copied from a document', () => {
    const input = replace(valid(), {
      ...get(valid(), 'insurance'),
      expiresOn: null,
      coversHire: null,
    });
    expect(codes(input).filter((c) => c.startsWith('MISSING_DETAIL'))).toEqual([
      'MISSING_DETAIL:insurance',
      'MISSING_DETAIL:insurance',
    ]);
  });

  it('blocks expired documents and ones that lapse within the minimum', () => {
    const expired = replace(valid(), { ...get(valid(), 'inspection'), expiresOn: '2027-01-09' });
    expect(codes(expired)).toContain('DOCUMENT_EXPIRED:inspection');
    const soon = replace(valid(), { ...get(valid(), 'licence_decal'), expiresOn: '2027-01-20' });
    expect(codes(soon)).toContain('EXPIRES_TOO_SOON:licence_decal');
    const edge = replace(valid(), { ...get(valid(), 'licence_decal'), expiresOn: '2027-01-24' });
    expect(codes(edge)).toEqual([]);
  });

  it('rejects impossible dates and a document that expires before it was issued', () => {
    const fake = replace(valid(), { ...get(valid(), 'inspection'), expiresOn: '2027-02-31' });
    expect(codes(fake)).toContain('BAD_DATE:inspection');
    const backwards = replace(valid(), {
      ...get(valid(), 'inspection'),
      issuedOn: '2027-03-01',
      expiresOn: '2027-02-01',
    });
    expect(codes(backwards)).toContain('BAD_DATE:inspection');
    const far = replace(valid(), { ...get(valid(), 'driver_licence'), expiresOn: '2099-01-01' });
    expect(codes(far)).toContain('BAD_DATE:driver_licence');
  });

  it('blocks insurance that does not cover hire', () => {
    const input = replace(valid(), { ...get(valid(), 'insurance'), coversHire: false });
    expect(codes(input)).toContain('INSURANCE_NOT_FOR_HIRE:insurance');
  });

  it('names the document whose plate disagrees', () => {
    const input = replace(valid(), { ...get(valid(), 'vehicle_photo'), plateNumber: 'H 4321' });
    const report = runAutomatedChecks(input, today);
    expect(report.findings).toEqual([
      expect.objectContaining({
        code: 'PLATE_MISMATCH',
        kind: 'vehicle_photo',
        severity: 'blocker',
      }),
    ]);
  });

  it('applies the vehicle rules from the sign-up policy', () => {
    const old = valid({ vehicle: { ...valid().vehicle, year: 2005 } });
    expect(codes(old)).toEqual(
      expect.arrayContaining(['VEHICLE_MISMATCH:registration', 'VEHICLE_TOO_OLD:-']),
    );
    const small = valid({ vehicle: { ...valid().vehicle, passengerSeats: 2 } });
    expect(codes(small)).toEqual(['TOO_FEW_SEATS:-']);
  });

  it('sends name differences and shared plates to a person without blocking', () => {
    const stranger = replace(valid(), {
      ...get(valid(), 'driver_licence'),
      holderName: 'Mary Joseph',
    });
    const report = runAutomatedChecks(stranger, today, { platesInUse: new Set(['H1234']) });
    expect(report.ready).toBe(true);
    expect(report.findings.map((f) => [f.code, f.severity])).toEqual([
      ['PLATE_IN_USE', 'review'],
      ['NAME_MISMATCH', 'review'],
    ]);
  });

  it('flags insurance held by someone other than the registered owner', () => {
    const input = replace(valid(), { ...get(valid(), 'insurance'), holderName: 'Acme Taxis Ltd' });
    expect(codes(input)).toContain('NAME_MISMATCH:insurance');
  });

  it('reports no tier while something blocks', () => {
    expect(runAutomatedChecks(without(valid(), 'inspection'), today).tier).toBeNull();
  });
});

describe('the case', () => {
  const draft = (input = valid()): VerificationCase => newCase(input);
  const submitted = (): VerificationCase => {
    const r = submitCase(draft(), today);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  };
  const approval = {
    outcome: 'approve',
    reviewer: 'A. Reviewer',
    note: 'Phoned the insurer',
    confirmed: REVIEW_CHECKLIST,
  } as const;

  it('goes to a person when the checks pass', () => {
    const c = submitted();
    expect(c.status).toBe('in_review');
    expect(c.tier).toBe('xl');
    expect(c.history.map((e) => e.type)).toEqual(['submitted']);
  });

  it('is sent straight back, with reasons, when a check blocks', () => {
    const r = submitCase(draft(without(valid(), 'insurance')), today);
    expect(r.ok && r.value.status).toBe('needs_changes');
    expect(r.ok && r.value.findings.some((f) => f.code === 'MISSING_DOCUMENT')).toBe(true);
    expect(r.ok && r.value.history.map((e) => e.type)).toEqual(['submitted', 'sent_back']);
  });

  it('cannot be submitted twice or edited while it is being reviewed', () => {
    expect(submitCase(submitted(), today)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'WRONG_STATE' }),
    });
  });

  it('cannot be approved before it is in review', () => {
    const r = decideCase(draft(), approval, today);
    expect(r.ok).toBe(false);
  });

  it('needs the reviewer to confirm every item and name themselves', () => {
    const partial = decideCase(
      submitted(),
      { ...approval, confirmed: ['documents_look_genuine'] },
      today,
    );
    expect(partial.ok ? '' : partial.error.code).toBe('CHECKLIST_INCOMPLETE');
    const anon = decideCase(submitted(), { ...approval, reviewer: ' ' }, today);
    expect(anon.ok ? '' : anon.error.code).toBe('REVIEWER_REQUIRED');
  });

  it('approves, and records who and when', () => {
    const r = decideCase(submitted(), approval, today);
    expect(r.ok && r.value.status).toBe('approved');
    expect(r.ok && r.value.history.at(-1)).toEqual({
      on: today,
      type: 'approved',
      by: 'A. Reviewer',
      note: 'Phoned the insurer',
    });
  });

  it('refuses approval when a document lapsed while the application waited', () => {
    const waiting = submitted();
    const later = decideCase(waiting, approval, '2027-06-20');
    expect(later.ok ? '' : later.error.code).toBe('CHECKS_FAIL');
  });

  it('rejects only with a reason for the driver', () => {
    const blank = decideCase(submitted(), { ...approval, outcome: 'reject', note: '' }, today);
    expect(blank.ok ? '' : blank.error.code).toBe('NOTE_REQUIRED');
    const done = decideCase(
      submitted(),
      { ...approval, outcome: 'reject', note: 'Blurry photos' },
      today,
    );
    expect(done.ok && done.value.status).toBe('rejected');
  });

  it('lets a rejected or approved case be reopened, and nothing else', () => {
    const rejected = decideCase(
      submitted(),
      { ...approval, outcome: 'reject', note: 'Blurry' },
      today,
    );
    if (!rejected.ok) throw new Error('setup');
    const reopened = reopenCase(rejected.value, today);
    expect(reopened.ok && reopened.value.status).toBe('draft');
    expect(reopenCase(submitted(), today).ok).toBe(false);
  });
});

describe('standing', () => {
  const approved = (): VerificationCase => {
    const s = submitCase(newCase(valid()), today);
    if (!s.ok) throw new Error('setup');
    const d = decideCase(
      s.value,
      { outcome: 'approve', reviewer: 'R', note: '', confirmed: REVIEW_CHECKLIST },
      today,
    );
    if (!d.ok) throw new Error('setup');
    return d.value;
  };

  it('lists expiries soonest first', () => {
    expect(expiries(approved(), today).map((e) => [e.kind, e.daysLeft])).toEqual([
      ['inspection', 141],
      ['licence_decal', 171],
      ['insurance', 263],
      ['driver_licence', 1118],
    ]);
  });

  it('is not verified until approved', () => {
    expect(standing(newCase(valid()), today)).toEqual({
      state: 'not_verified',
      canTakeRides: false,
    });
  });

  it('is active, with nothing to renew, early in the year', () => {
    expect(standing(approved(), today)).toEqual({
      state: 'active',
      canTakeRides: true,
      expiring: [],
    });
  });

  it('stays active but lists what to renew inside the reminder window', () => {
    const s = standing(approved(), '2027-05-15');
    expect(s.state).toBe('active');
    expect(s.state === 'active' && s.expiring.map((e) => e.kind)).toEqual(['inspection']);
  });

  it('suspends the day a document runs out, without anyone acting', () => {
    expect(standing(approved(), '2027-05-31').canTakeRides).toBe(true);
    const next = standing(approved(), '2027-06-01');
    expect(next.canTakeRides).toBe(false);
    expect(next.state === 'suspended' && next.lapsed.map((e) => e.kind)).toEqual(['inspection']);
  });

  it('reminds on the policy days only', () => {
    const c = approved();
    expect(remindersDue(c, '2027-05-01').map((e) => [e.kind, e.daysLeft])).toEqual([
      ['inspection', 30],
    ]);
    expect(remindersDue(c, '2027-05-02')).toEqual([]);
    expect(remindersDue(c, '2027-05-30').map((e) => e.daysLeft)).toEqual([1]);
    expect(remindersDue(newCase(valid()), '2027-05-01')).toEqual([]);
  });
});
